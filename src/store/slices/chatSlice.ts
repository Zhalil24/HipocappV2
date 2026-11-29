import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { BaseService } from '../../core/services/baseService';
import { UserDataModel } from '@/core/models/user/userDataModel';
import { chatModelInitialState, InitialChatModel } from '@/core/models/chat/chatModel';
import hubService from '@/core/hubService/hubService';
import { readUser } from '@/core/services/authSession';
import { AddGroupMemberDto, GroupMemberDto, GroupMessageModel, GroupModel, MarkMessageModel, MessageModel, UnreadCountItem } from '@/core/models/chatMessage/messageModel';

const baseService = new BaseService();

type ThunkConfig = { rejectValue: string };

const currentUserId = (): number => Number(readUser()?.id ?? 0);

/** The other person in a private conversation, seen from this user. */
const peerOf = (m: MessageModel): number =>
    Number(m.fromUserId) === currentUserId() ? Number(m.toUserId) : Number(m.fromUserId);

const newClientId = (): string =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const normalizeGroupMessage = (raw: any): GroupMessageModel => ({
    ...raw,
    id: raw?.id ?? null,
    clientMessageId: raw?.clientMessageId ?? null,
    messageText: String(raw?.messageText ?? ""),
    sentAt: raw?.sentOn ?? raw?.sentAt ?? new Date().toISOString(),
});

export const fetchUsers = createAsyncThunk<UserDataModel[], void, ThunkConfig>(
    'user/fetchUsers',
    async (_, { rejectWithValue }) => {
        const res = await baseService.get<UserDataModel[]>('/api/user/all');
        if (!Array.isArray(res)) {
            return rejectWithValue('Kullanıcılar alınamadı');
        }
        return res;
    }
);

/** Messages that arrived while this device was offline. */
export const syncMissedMessages = createAsyncThunk<void, void, ThunkConfig>(
    "chat/syncMissedMessages",
    async (_, { dispatch, getState }) => {
        const since = (getState() as { chat: InitialChatModel }).chat.lastSyncAt ?? new Date(Date.now() - 5 * 60_000).toISOString();
        const res = await baseService.get<any>("/api/chat/sync", { since });
        if (!res?.isSuccess || !res.data) return;
        for (const m of res.data.privateMessages ?? []) {
            dispatch(upsertPrivateMessage({ peerId: peerOf(m), message: { ...m, pending: false } }));
        }
        for (const m of res.data.groupMessages ?? []) {
            dispatch(upsertGroupMessage(normalizeGroupMessage(m)));
        }
        dispatch(setLastSyncAt(res.data.serverTimeUtc));
        dispatch(fetchUnreadCounts({ userId: currentUserId() }));
    }
);


/** Adds a message or replaces the copy with the same id / client id, so nothing appears twice. */
const upsertInto = <T extends { id?: number | null; clientMessageId?: string | null }>(list: T[], message: T) => {
    const index = list.findIndex(m =>
        (message.id != null && m.id === message.id) ||
        (!!message.clientMessageId && m.clientMessageId === message.clientMessageId));
    if (index >= 0) list[index] = { ...list[index], ...message };
    else list.push(message);
};

let listenersAttached = false;

export const startConnection = createAsyncThunk<void, number, ThunkConfig>(
    "chat/startConnection",
    async (_userId, { dispatch }) => {
        if (!listenersAttached) {
            listenersAttached = true;
            hubService.onStatus(status => dispatch(setConnectionStatus(status)));
            hubService.on("UserConnected", (id: number) => dispatch(userConnected(Number(id))));
            hubService.on("UserDisconnected", (id: number) => dispatch(userDisconnected(Number(id))));
            hubService.on("ReceivePrivateMessage", (msg: MessageModel) => {
                dispatch(upsertPrivateMessage({ peerId: peerOf(msg), message: { ...msg, pending: false } }));
                if (Number(msg.fromUserId) !== currentUserId()) {
                    dispatch(clearTypingForUser(Number(msg.fromUserId)));
                    dispatch(incrementUnread(Number(msg.fromUserId)));
                    showBrowserNotification(`Yeni mesaj`, String(msg.messageText ?? ""));
                }
            });
            hubService.on("ReceiveGroupMessage", (raw: any) => {
                dispatch(upsertGroupMessage(normalizeGroupMessage(raw)));
            });
            hubService.on("MessagesRead", (readerUserId: number) => {
                if (Number(readerUserId) !== currentUserId()) dispatch(markMyMessagesRead(Number(readerUserId)));
            });
            hubService.on("UserTyping", (userId: number) => dispatch(setTyping({ userId: Number(userId) })));
            hubService.on("GroupTyping", (groupId: number, userId: number) => dispatch(setTyping({ userId: Number(userId), groupId: Number(groupId) })));
            hubService.on("RemovedFromGroup", (groupId: number) => dispatch(removeGroupLocal(Number(groupId))));
            hubService.on("GroupDeleted", (groupId: number) => dispatch(removeGroupLocal(Number(groupId))));
            const refreshGroups = () => dispatch(fetchGroups({ userId: currentUserId() }));
            hubService.on("AddedToGroup", refreshGroups);
            hubService.on("GroupUpdated", refreshGroups);
            hubService.onReconnected(async () => {
                const res = await hubService.invoke("GetOnlineUsers");
                if (Array.isArray(res)) dispatch(setOnlineUsers(res.map(Number)));
                dispatch(syncMissedMessages());
            });
        }

        dispatch(setLastSyncAt(new Date().toISOString()));
        await hubService.startConnection();
        const initial = await hubService.invoke("GetOnlineUsers");
        if (Array.isArray(initial)) {
            dispatch(setOnlineUsers(initial.map((e: any) => Number(e)).filter((n: number) => !isNaN(n))));
        }
    }
);

/** Shows a system notification while the tab is in the background, if the user allowed it. */
const showBrowserNotification = (title: string, body: string) => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted" || !document.hidden) return;
    if (localStorage.getItem("notifyInBrowser") === "false") return;
    try {
        new Notification(title, { body: body.length > 120 ? `${body.slice(0, 120)}…` : body, icon: "/favicon.ico", tag: "hipocapp-message" });
    } catch {
        // Some mobile browsers only allow notifications from a service worker.
    }
};

export const disconnectUser =
    (_userId: number) => async () => {
        await hubService.stopConnection();
    };


export const joinGroup = createAsyncThunk<void, { groupId: number }, ThunkConfig>(
    "chat/joinGroup",
    async ({ groupId }, { rejectWithValue }) => {
        try {
            await hubService.joinGroup(groupId);
        } catch (err) {
            return rejectWithValue("JoinGroup failed");
        }
    }
);

export const getOnlineUsers = createAsyncThunk<number[], void, ThunkConfig>(
    "chat/getOnlineUsers",
    async (_, { rejectWithValue }) => {
        const result = await hubService.invoke("GetOnlineUsers");
        const users = Array.isArray(result)
            ? result.map((e) => Number(e)).filter((e) => !isNaN(e))
            : [];
        return users;
    }
);

const blockedMessage = (err: unknown) =>
    String((err as Error)?.message ?? "").includes("blocked")
        ? "Bu kullanıcıyla mesajlaşamazsınız."
        : "Mesaj gönderilemedi. Bağlantı gelince tekrar deneyin.";

/**
 * Shows the message at once and sends it with a client id. Sending again with the same id
 * (retry button) never creates a duplicate, even if the first attempt actually reached the server.
 */
export const sendPrivateMessage = createAsyncThunk<
    void,
    { toUserId: number; message: MessageModel },
    { rejectValue: string }
>(
    "chat/sendPrivateMessage",
    async ({ toUserId, message }, { dispatch, rejectWithValue }) => {
        const clientMessageId = message.clientMessageId ?? newClientId();
        const text = String(message.messageText ?? "");
        dispatch(upsertPrivateMessage({
            peerId: Number(toUserId),
            message: {
                id: null, fromUserId: currentUserId(), toUserId: Number(toUserId), messageText: text,
                sentAt: new Date().toISOString(), isRead: false, clientMessageId, pending: true, failed: false,
            },
        }));
        try {
            const saved = await hubService.invokeOrThrow<MessageModel>("SendPrivate", Number(toUserId), text, clientMessageId);
            dispatch(upsertPrivateMessage({ peerId: Number(toUserId), message: { ...saved, clientMessageId, pending: false, failed: false } }));
        } catch (err) {
            dispatch(markPrivateFailed({ peerId: Number(toUserId), clientMessageId }));
            return rejectWithValue(blockedMessage(err));
        }
    }
);

export const sendGroupMessage = createAsyncThunk<
    void,
    { groupId: number; messageText: string; clientMessageId?: string },
    { rejectValue: string }
>(
    "chat/sendGroupMessage",
    async ({ groupId, messageText, clientMessageId: retryId }, { dispatch, rejectWithValue }) => {
        const clientMessageId = retryId ?? newClientId();
        const user = readUser();
        dispatch(upsertGroupMessage({
            id: null, clientMessageId, groupId, fromUserId: currentUserId(), messageText,
            fromUserName: String((user as any)?.username ?? ""), sentAt: new Date().toISOString(), pending: true, failed: false,
        }));
        try {
            const saved = await hubService.invokeOrThrow("SendGroup", groupId, messageText, clientMessageId);
            dispatch(upsertGroupMessage({ ...normalizeGroupMessage(saved), clientMessageId, pending: false, failed: false }));
        } catch (err) {
            dispatch(markGroupFailed({ groupId, clientMessageId }));
            return rejectWithValue(blockedMessage(err));
        }
    }
);

/** Throttled "typing…" signal; the other side hides it after a few seconds. */
const lastTypingSent: Record<string, number> = {};
export const notifyTyping = (target: { toUserId?: number; groupId?: number }) => {
    const key = target.groupId ? `g${target.groupId}` : `u${target.toUserId}`;
    const now = Date.now();
    if (now - (lastTypingSent[key] ?? 0) < 3000) return;
    lastTypingSent[key] = now;
    if (target.groupId) hubService.send("TypingInGroup", target.groupId);
    else if (target.toUserId) hubService.send("Typing", target.toUserId);
};

/** Marks the open conversation read and tells the sender (read receipts). */
export const markConversationRead = (otherUserId: number) => {
    hubService.send("MarkRead", otherUserId);
};

export const markGroupRead = createAsyncThunk<number, number, ThunkConfig>(
    "chat/markGroupRead",
    async (groupId) => {
        await baseService.post(`/api/chat/group-read?groupId=${groupId}`);
        return groupId;
    }
);

export const fetchGroupUnreadCounts = createAsyncThunk<Record<number, number>, void, ThunkConfig>(
    "chat/fetchGroupUnreadCounts",
    async (_, { rejectWithValue }) => {
        const res = await baseService.get<any>("/api/chat/unread-summary");
        if (!res?.isSuccess || !res.data) return rejectWithValue("Okunmamış grup mesajları alınamadı");
        const map: Record<number, number> = {};
        for (const g of res.data.groups ?? []) map[Number(g.groupId)] = Number(g.count);
        return map;
    }
);

export const fetchGroupMessages = createAsyncThunk<
    { groupId: number; items: GroupMessageModel[] },
    number,
    { rejectValue: string }
>(
    "chat/fetchGroupMessages",
    async (groupId, { rejectWithValue }) => {
        const res = await baseService.get<any[]>("/api/chat/group-messages", { groupId, take: 50 });
        if (!res?.isSuccess || !Array.isArray(res.data)) {
            return rejectWithValue(res?.message || "Grup mesajları alınamadı.");
        }
        return { groupId, items: res.data.map(normalizeGroupMessage) };
    }
);



const PAGE_SIZE = 50;

const normalizePrivateMessage = (m: any): MessageModel => ({
    id: m.id ?? m.Id ?? null,
    fromUserId: (m.fromUserId ?? m.FromUserId ?? null) as number | null,
    toUserId: (m.toUserId ?? m.ToUserId) as number,
    messageText: String(m.messageText ?? m.MessageText ?? ""),
    sentAt: typeof (m.sentAt ?? m.SentAt) === "string" ? (m.sentAt ?? m.SentAt) : new Date(m.sentAt ?? m.SentAt).toISOString(),
    isRead: (m.isRead ?? m.IsRead ?? null) as boolean | null,
    clientMessageId: m.clientMessageId ?? m.ClientMessageId ?? null,
});

/** The newest page of a conversation; older pages come with fetchOlderConversationMessages. */
export const fetchConversationMessages = createAsyncThunk<
    MessageModel[],
    { fromUserId: number; toUserId: number },
    { rejectValue: string }
>(
    "chat/fetchConversationMessages",
    async ({ toUserId }, { rejectWithValue }) => {
        const res = await baseService.get<any[]>("/api/chat/conversation", { otherUserId: toUserId, take: PAGE_SIZE });
        if (!res?.isSuccess || !Array.isArray(res.data)) {
            return rejectWithValue(res?.message || "Mesajlar alınamadı.");
        }
        return res.data.map(normalizePrivateMessage);
    }
);

export const fetchOlderConversationMessages = createAsyncThunk<
    MessageModel[],
    { toUserId: number },
    ThunkConfig
>(
    "chat/fetchOlderConversationMessages",
    async ({ toUserId }, { getState, rejectWithValue }) => {
        const list = (getState() as { chat: InitialChatModel }).chat.messagesByUser[toUserId] ?? [];
        const ids = list.map(m => Number(m.id)).filter(id => id > 0);
        if (ids.length === 0) return [];
        const res = await baseService.get<any[]>("/api/chat/conversation", { otherUserId: toUserId, beforeId: Math.min(...ids), take: PAGE_SIZE });
        if (!res?.isSuccess || !Array.isArray(res.data)) return rejectWithValue("Eski mesajlar alınamadı.");
        return res.data.map(normalizePrivateMessage);
    }
);

export const fetchOlderGroupMessages = createAsyncThunk<
    GroupMessageModel[],
    { groupId: number },
    ThunkConfig
>(
    "chat/fetchOlderGroupMessages",
    async ({ groupId }, { getState, rejectWithValue }) => {
        const list = (getState() as { chat: InitialChatModel }).chat.messageByGroup[groupId] ?? [];
        const ids = list.map(m => Number(m.id)).filter(id => id > 0);
        if (ids.length === 0) return [];
        const res = await baseService.get<any[]>("/api/chat/group-messages", { groupId, beforeId: Math.min(...ids), take: PAGE_SIZE });
        if (!res?.isSuccess || !Array.isArray(res.data)) return rejectWithValue("Eski mesajlar alınamadı.");
        return res.data.map(normalizeGroupMessage);
    }
);


export const fetchLastMessages = createAsyncThunk<
    MessageModel[],
    { userId: number },
    { rejectValue: string }
>(
    "chat/fetchLastMessages",
    async ({ userId }, { rejectWithValue }) => {
        const res = await baseService.get<MessageModel[]>("/api/chat/LastMessages", { userId });

        if (!res?.isSuccess || !Array.isArray(res.data)) {
            return rejectWithValue(res?.message || "Son mesajlar alınamadı");
        }
        const list: MessageModel[] = res.data.map((m: any) => ({
            id: m.id ?? m.Id ?? null,
            fromUserId: Number(m.fromUserId ?? m.FromUserId ?? null),
            toUserId: Number(m.toUserId ?? m.ToUserId ?? null),
            messageText: String(m.messageText ?? m.MessageText ?? ""),
            sentAt:
                typeof (m.sentAt ?? m.SentAt) === "string"
                    ? (m.sentAt ?? m.SentAt)
                    : new Date(m.sentAt ?? m.SentAt ?? Date.now()).toISOString(),
            isRead: Boolean(m.isRead ?? m.IsRead ?? false),
        }));
        list.sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
        return list;
    }
);


export const fetchUnreadCounts = createAsyncThunk<
    Record<number, number>,
    { userId: number },
    { rejectValue: string }
>(
    "chat/fetchUnreadCounts",
    async ({ userId }, { rejectWithValue }) => {
        const res = await baseService.get<UnreadCountItem[]>(
            "/api/chat/GetUnreadMessagesForUser",
            { userId }
        );

        if (!res?.isSuccess || !res.data) {
            return rejectWithValue(res?.message || "Okunmamış sayıları alınamadı");
        }
        const arr = Array.isArray(res.data) ? res.data : [res.data];
        const map: Record<number, number> = {};
        for (const it of arr) {
            const id = Number((it as any).fromUserId ?? (it as any).FromUserId);
            const cnt = Number((it as any).count ?? (it as any).Count ?? 0);
            if (!Number.isNaN(id) && id > 0) map[id] = cnt;
        }
        return map;
    }
);

export const markMessagesAsRead = createAsyncThunk<
    MarkMessageModel,
    MarkMessageModel,
    { rejectValue: string }
>(
    "chat/markMessagesAsRead",
    async ({ fromUserId, toUserId }, { rejectWithValue }) => {
        const res = await baseService.put<MarkMessageModel, void>(
            "/api/chat/MarkMessagesAsRead",
            { fromUserId, toUserId }
        );
        if (!res?.isSuccess) {
            return rejectWithValue(res?.message ?? "Mesajlar okundu olarak işaretlenemedi");
        }
        return { fromUserId, toUserId };
    }
);

export const fetchGroups = createAsyncThunk<
    GroupModel[],
    { userId: number },
    { rejectValue: string }
>(
    "chat/fetchGroups",
    async ({ userId }, { rejectWithValue }) => {
        const res = await baseService.get<any>("/api/chat/GetGroups", { userId });

        const data = Array.isArray(res) ? res : (res?.data ?? null);
        if (!data) {
            return rejectWithValue(res?.message ?? "Gruplar alınamadı");
        }

        const arr = Array.isArray(data) ? data : [data];
        return arr.map((g: any) => ({
            id: Number(g.id ?? g.Id),
            groupName: g.groupName ?? g.GroupName ?? "",
            createdOn: String(g.createdOn ?? g.CreatedOn ?? ""),
            members: ((g.members ?? g.Members) ?? []).map((m: any) => ({
                groupId: Number(m.groupId ?? m.GroupId),
                userId: Number(m.userId ?? m.UserId),
                userName: m.userName ?? m.UserName ?? undefined,
                joinedOn: String(m.joinedOn ?? m.JoinedOn ?? ""),
            })),
        })) as GroupModel[];
    }
);

export const deleteGroup = createAsyncThunk<
    { groupId: number; message: string },
    { groupId: number },
    { rejectValue: string }
>(
    "chat/deleteGroup",
    async ({ groupId }, { rejectWithValue }) => {
        if (!groupId || groupId <= 0) {
            return rejectWithValue("Geçersiz grup ID.");
        }
        const res = await baseService.delete<any>(`/api/chat/DeleteGroup?groupId=${groupId}`);
        const ok = res?.isSuccess ?? false;
        if (!ok) {
            return rejectWithValue(res?.message || "Grup silinemedi.");
        }
        return { groupId, message: res.message! };
    }
);

export const fetchGroupMembers = createAsyncThunk<
    { groupId: number; members: GroupMemberDto[] },
    { groupId: number },
    { rejectValue: string }
>(
    "chat/fetchGroupMembers",
    async ({ groupId }, { rejectWithValue }) => {
        if (!groupId || groupId <= 0) {
            return rejectWithValue("Geçersiz grup ID.");
        }
        const res = await baseService.get<GroupMemberDto[]>(
            "/api/chat/GetGroupMembers",
            { groupId }
        );

        const ok = res?.isSuccess ?? false;
        if (!ok || !res.data) {
            return rejectWithValue(res?.message || "Grup üyeleri alınamadı.");
        }

        return { groupId, members: res.data };
    }
);

export const addMembersToGroup = createAsyncThunk<
    { groupId: number; userIds: number[]; message: string },
    { groupId: number; userIds: number[] },
    { rejectValue: string }
>(
    "chat/addMembersToGroup",
    async ({ groupId, userIds }, { rejectWithValue }) => {
        if (!groupId || groupId <= 0 || !userIds?.length) {
            return rejectWithValue("Geçersiz grup veya kullanıcı bilgileri.");
        }
        const payload = { groupId, userId: userIds };
        const res = await baseService.post<AddGroupMemberDto, AddGroupMemberDto>("/api/chat/AddMembersToGroup", payload);
        const ok = res?.isSuccess ?? false;
        if (!ok) {
            return rejectWithValue(res?.message || "Üyeler eklenemedi.");
        }
        return { groupId, userIds, message: res?.message || "Üyeler başarıyla eklendi." };
    }
);

export const deleteMemberFromGroup = createAsyncThunk<
    { groupId: number; userId: number },
    { groupId: number; userId: number },
    { rejectValue: string }
>(
    "chat/deleteMemberFromGroup",
    async ({ groupId, userId }, { rejectWithValue }) => {
        if (!groupId || !userId) {
            return rejectWithValue("Geçersiz grup veya kullanıcı ID.");
        }
        const res = await baseService.delete<{ isSuccess: boolean; message?: string }>(
            "/api/chat/DeleteMemberFromGroup",
            { params: { groupId, userId } }
        );
        if (!res || !(res as any).isSuccess) {
            return rejectWithValue(res?.message || "Kullanıcı gruptan çıkarılamadı.");
        }

        return { groupId, userId };
    }
);

export const updateGroup = createAsyncThunk<
    { groupId: number; groupName: string },
    { groupId: number; groupName: string },
    { rejectValue: string }
>(
    "chat/updateGroup",
    async ({ groupId, groupName }, { rejectWithValue }) => {
        if (!groupId || !groupName?.trim()) {
            return rejectWithValue("Geçersiz grup ID veya isim.");
        }

        const res = await baseService.post<
            { groupId: number; groupName: string; userIds: number[] },
            { isSuccess: boolean; message?: string }
        >(
            "/api/chat/UpdateGroup",
            {
                groupId,
                groupName,
                userIds: []
            }
        );

        if (!res || !(res as any).isSuccess) {
            return rejectWithValue(res?.message || "Grup güncellenemedi.");
        }

        return { groupId, groupName };
    }
);


const chatSlice = createSlice({
    name: "chat",
    initialState: chatModelInitialState as InitialChatModel,
    reducers: {
        clearMessage: (state) => {
            state.message = null;
        },

        setUsers: (state, action: PayloadAction<UserDataModel[]>) => {
            state.users = action.payload;
        },
        setGroups: (state, action: PayloadAction<GroupModel[]>) => {
            state.groups = action.payload;
        },
        setChats: (state, action: PayloadAction<UserDataModel[]>) => {
            state.chats = action.payload;
        },

        userConnected: (state, action: PayloadAction<number>) => {
            const id = Number(action.payload);
            if (!state.onlineUsers.includes(id)) state.onlineUsers.push(id);
        },
        userDisconnected: (state, action: PayloadAction<number>) => {
            const id = Number(action.payload);
            state.onlineUsers = state.onlineUsers.filter(x => x !== id);
        },
        setOnlineUsers: (state, action: PayloadAction<number[]>) => {
            state.onlineUsers = action.payload.map(Number);
        },

        upsertPrivateMessage: (state, action: PayloadAction<{ peerId: number; message: MessageModel }>) => {
            const { peerId, message } = action.payload;
            upsertInto(state.messagesByUser[peerId] ?? (state.messagesByUser[peerId] = []), message);
        },
        markPrivateFailed: (state, action: PayloadAction<{ peerId: number; clientMessageId: string }>) => {
            const m = state.messagesByUser[action.payload.peerId]?.find(x => x.clientMessageId === action.payload.clientMessageId);
            if (m) { m.pending = false; m.failed = true; }
        },
        upsertGroupMessage: (state, action: PayloadAction<GroupMessageModel>) => {
            const message = action.payload;
            upsertInto(state.messageByGroup[message.groupId] ?? (state.messageByGroup[message.groupId] = []), message);
        },
        markGroupFailed: (state, action: PayloadAction<{ groupId: number; clientMessageId: string }>) => {
            const m = state.messageByGroup[action.payload.groupId]?.find(x => x.clientMessageId === action.payload.clientMessageId);
            if (m) { m.pending = false; m.failed = true; }
        },
        /** The other user read my messages (read receipt). */
        markMyMessagesRead: (state, action: PayloadAction<number>) => {
            const readerId = action.payload;
            for (const m of state.messagesByUser[readerId] ?? []) {
                if (Number(m.toUserId) === readerId) m.isRead = true;
            }
        },
        incrementUnread: (state, action: PayloadAction<number>) => {
            const id = action.payload;
            state.unreadCounts = { ...state.unreadCounts, [id]: (state.unreadCounts?.[id] ?? 0) + 1 };
        },
        setTyping: (state, action: PayloadAction<{ userId: number; groupId?: number }>) => {
            const { userId, groupId } = action.payload;
            if (groupId) {
                state.typingByGroup[groupId] = { ...(state.typingByGroup[groupId] ?? {}), [userId]: Date.now() };
            } else {
                state.typingByUser[userId] = Date.now();
            }
        },
        clearTypingForUser: (state, action: PayloadAction<number>) => {
            delete state.typingByUser[action.payload];
        },
        setConnectionStatus: (state, action: PayloadAction<InitialChatModel["connectionStatus"]>) => {
            state.connectionStatus = action.payload;
            state.connected = action.payload === "connected";
        },
        setLastSyncAt: (state, action: PayloadAction<string>) => {
            state.lastSyncAt = action.payload;
        },
        /** Kept for existing callers. */
        addIncomingMessage: (state, action: PayloadAction<MessageModel>) => {
            const peerId = peerOf(action.payload);
            upsertInto(state.messagesByUser[peerId] ?? (state.messagesByUser[peerId] = []), action.payload);
        },
        addOutgoingMessage: (state, action: PayloadAction<MessageModel>) => {
            const peerId = Number(action.payload.toUserId);
            upsertInto(state.messagesByUser[peerId] ?? (state.messagesByUser[peerId] = []), action.payload);
        },
        addIncomingMessageGroup: (state, action: PayloadAction<GroupMessageModel>) => {
            upsertInto(state.messageByGroup[action.payload.groupId] ?? (state.messageByGroup[action.payload.groupId] = []), action.payload);
        },
        addOutgoingMessageGroup: (state, action: PayloadAction<GroupMessageModel>) => {
            upsertInto(state.messageByGroup[action.payload.groupId] ?? (state.messageByGroup[action.payload.groupId] = []), action.payload);
        },


        clearUnreadForUser(state, action: PayloadAction<number>) {
            const id = action.payload;
            const curr = state.unreadCounts ?? {};
            state.unreadCounts = { ...curr, [id]: 0 };
        },
        markPartnerMsgsReadLocal(state, action: PayloadAction<number>) {
            const fromId = action.payload;
            const list = state.messagesByUser?.[fromId] ?? [];
            for (const m of list) {
                if (Number(m.fromUserId) === fromId) m.isRead = true;
            }
        },
        removeGroupLocal: (state, action) => {
            const gid = action.payload as number;
            state.groups = (state.groups ?? []).filter(g => Number(g.id) !== gid);
            if (state.messageByGroup && gid in state.messageByGroup) {
                delete state.messageByGroup[gid];
            }
        },
        clearGroupMembers(state, action) {
            const gid = Number(action.payload);
            delete state.groupMembersByGroup[gid];
            delete state.groupMembersLoadingByGroup[gid];
            delete state.groupMembersErrorByGroup[gid];
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(deleteGroup.fulfilled, (state, action) => {
                const { groupId } = action.payload;
                state.groups = (state.groups ?? []).filter(g => Number(g.id) !== Number(groupId));
                if (state.messageByGroup && groupId in state.messageByGroup) {
                    delete state.messageByGroup[groupId];
                }
            })

            .addCase(deleteMemberFromGroup.fulfilled, (state, action) => {
                const { groupId, userId } = action.payload;
                const members = state.groupMembersByGroup[groupId] ?? [];
                state.groupMembersByGroup[groupId] = members.filter(m => Number(m.userId) !== Number(userId));
            })
            .addCase(fetchGroupMembers.pending, (state, action) => {
                const gid = action.meta.arg.groupId;
                state.groupMembersLoadingByGroup[gid] = true;
                state.groupMembersErrorByGroup[gid] = null;
            })
            .addCase(fetchGroupMembers.fulfilled, (state, action) => {
                const { groupId, members } = action.payload;
                state.groupMembersLoadingByGroup[groupId] = false;
                state.groupMembersByGroup[groupId] = members;
                state.groupMembersErrorByGroup[groupId] = null;
            })
            .addCase(fetchGroupMembers.rejected, (state, action) => {
                const gid = action.meta.arg.groupId;
                state.groupMembersLoadingByGroup[gid] = false;
                state.groupMembersErrorByGroup[gid] = action.payload || "Grup üyeleri alınamadı.";
            })

            .addCase(addMembersToGroup.pending, (state, action) => {
                const gid = action.meta.arg.groupId;
                state.addMembersLoadingByGroup![gid] = true;
                state.addMembersErrorByGroup![gid] = null;
            })
            .addCase(addMembersToGroup.fulfilled, (state, action) => {
                const { groupId, userIds } = action.payload;
                state.addMembersLoadingByGroup![groupId] = false;
                state.addMembersErrorByGroup![groupId] = null;

                const now = new Date().toISOString();
                const current = state.groupMembersByGroup[groupId] ?? [];

                const users = state.users ?? [];
                const getName = (id: number) => {
                    const u: any = users.find((x: any) => Number(x.id) === Number(id));
                    return u?.username ?? u?.userName ?? u?.name ?? null;
                };

                const existingIds = new Set(current.map((m) => Number(m.userId)));
                const toAdd: GroupMemberDto[] = userIds
                    .filter((uid) => !existingIds.has(Number(uid)))
                    .map((uid) => ({
                        groupId,
                        userId: Number(uid),
                        userName: getName(Number(uid)),
                        joinedOn: now,
                    }));

                state.groupMembersByGroup[groupId] = [...current, ...toAdd];
            })
            .addCase(addMembersToGroup.rejected, (state, action) => {
                const gid = action.meta.arg.groupId;
                state.addMembersLoadingByGroup![gid] = false;
                state.addMembersErrorByGroup![gid] =
                    action.payload || "Üyeler eklenemedi.";
            })

            .addCase(fetchUsers.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchUsers.fulfilled, (state, action: PayloadAction<UserDataModel[]>) => {
                state.loading = false;
                state.users = action.payload;
            })
            .addCase(fetchUsers.rejected, (state, action) => {
                state.loading = false;
                state.error = action.error.message ?? "Bir hata oluştu.";
            })

            .addCase(startConnection.pending, (state) => {
                state.connecting = true;
                state.connected = false;
            })
            .addCase(startConnection.fulfilled, (state) => {
                state.connecting = false;
                state.connected = true;
            })
            .addCase(startConnection.rejected, (state, action) => {
                state.connecting = false;
                state.connected = false;
                state.error = action.payload ?? "Bağlantı başarısız";
            })

            .addCase(getOnlineUsers.fulfilled, (state, action: PayloadAction<number[] | undefined>) => {
                state.onlineUsers = action.payload ?? [];
            })

            .addCase(getOnlineUsers.rejected, (state, action) => {
                state.error = action.payload ?? "Online kullanıcı listesi alınamadı";
            })

            .addCase(fetchConversationMessages.fulfilled, (state, action) => {
                const peerId = Number(action.meta.arg.toUserId);
                if (!state.messagesByUser) state.messagesByUser = {};
                // Keep messages still being sent; the server copy replaces them once confirmed.
                const unsent = (state.messagesByUser[peerId] ?? []).filter(m =>
                    (m.pending || m.failed) && !action.payload.some(p => p.clientMessageId && p.clientMessageId === m.clientMessageId));
                state.messagesByUser[peerId] = [...action.payload, ...unsent];
                state.hasOlderByUser[peerId] = action.payload.length === PAGE_SIZE;
            })

            .addCase(fetchLastMessages.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchLastMessages.fulfilled, (state, action: PayloadAction<MessageModel[]>) => {
                state.loading = false;
                state.lastMessages = action.payload;
            })
            .addCase(fetchLastMessages.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) ?? action.error.message ?? "Son mesajlar alınamadı";
            })


            .addCase(fetchUnreadCounts.fulfilled, (state, action) => {
                state.unreadCounts = action.payload;
            })
            .addCase(fetchUnreadCounts.rejected, (state, action) => {
                state.error = (action.payload as string) ?? action.error.message ?? "Okunmamış sayıları alınamadı";
            })

            .addCase(markMessagesAsRead.fulfilled, (state, action) => {
                const { fromUserId } = action.payload;
                if (state.unreadCounts) {
                    state.unreadCounts[fromUserId] = 0;
                }
            })
            .addCase(markMessagesAsRead.rejected, (state, action) => {
                state.error = action.payload ?? action.error.message ?? "Mesajlar okundu olarak işaretlenemedi";
            })

            .addCase(fetchGroups.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchGroups.fulfilled, (state, action) => {
                state.loading = false;
                state.groups = action.payload;
            })
            .addCase(fetchGroups.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload ?? "Gruplar alınamadı";
            })

            .addCase(fetchGroupMessages.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchGroupMessages.fulfilled, (state, action) => {
                state.loading = false;
                const { groupId, items } = action.payload;
                if (!state.messageByGroup) state.messageByGroup = {};
                const unsent = (state.messageByGroup[groupId] ?? []).filter(m =>
                    (m.pending || m.failed) && !items.some(i => i.clientMessageId && i.clientMessageId === m.clientMessageId));
                state.messageByGroup[groupId] = [...items, ...unsent];
                state.hasOlderByGroup[groupId] = items.length === 50;
            })
            .addCase(fetchOlderConversationMessages.fulfilled, (state, action) => {
                const peerId = Number(action.meta.arg.toUserId);
                const current = state.messagesByUser[peerId] ?? [];
                const known = new Set(current.map(m => m.id));
                state.messagesByUser[peerId] = [...action.payload.filter(m => !known.has(m.id)), ...current];
                state.hasOlderByUser[peerId] = action.payload.length === PAGE_SIZE;
            })
            .addCase(fetchOlderGroupMessages.fulfilled, (state, action) => {
                const groupId = Number(action.meta.arg.groupId);
                const current = state.messageByGroup[groupId] ?? [];
                const known = new Set(current.map(m => m.id));
                state.messageByGroup[groupId] = [...action.payload.filter(m => !known.has(m.id)), ...current];
                state.hasOlderByGroup[groupId] = action.payload.length === PAGE_SIZE;
            })
            .addCase(fetchGroupUnreadCounts.fulfilled, (state, action) => {
                state.groupUnreadCounts = action.payload;
            })
            .addCase(markGroupRead.fulfilled, (state, action) => {
                state.groupUnreadCounts = { ...state.groupUnreadCounts, [action.payload]: 0 };
            })
            .addCase(fetchGroupMessages.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload ?? "Grup mesajları alınamadı";
            });


    },
});

export const {
    clearMessage, userConnected, clearGroupMembers, userDisconnected, removeGroupLocal, addOutgoingMessageGroup,
    addIncomingMessageGroup, clearUnreadForUser, markPartnerMsgsReadLocal, setOnlineUsers, addIncomingMessage,
    addOutgoingMessage, upsertPrivateMessage, markPrivateFailed, upsertGroupMessage, markGroupFailed, markMyMessagesRead,
    incrementUnread, setTyping, clearTypingForUser, setConnectionStatus, setLastSyncAt,
} = chatSlice.actions;
export default chatSlice.reducer;
