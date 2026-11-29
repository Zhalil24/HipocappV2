export type MessageModel = {
    id: number | null;
    fromUserId: number | null;
    toUserId: number;
    messageText: string;
    sentAt: string | Date;
    isRead: boolean | null;
    /** Generated on this device; lets a retried send and the server's echo be matched. */
    clientMessageId?: string | null;
    /** Shown greyed out until the server confirmed it. */
    pending?: boolean;
    failed?: boolean;
}

export type UnreadCountItem = { fromUserId: number; count: number };

export type MarkMessageModel = { fromUserId: number; toUserId: number; }

export type GroupMemberModel = {
    groupId: number;
    userId: number;
    userName?: string;
    joinedOn: string;
};

export type GroupModel = {
    id?: number;
    groupName: string;
    createdOn: string;
    members: GroupMemberModel[];
    description?: string;
};

export type GroupMessageModel = {
    id?: number | null;
    clientMessageId?: string | null;
    pending?: boolean;
    failed?: boolean;
    fromUserId: number;
    groupId: number;
    messageText?: string;
    fromUserName?: string;
    sentAt: string;
}

export type GroupMemberDto = {
  groupId: number;
  userId: number;
  userName?: string | null;
  joinedOn: string; 
}

export type AddGroupMemberDto = {
  groupId: number;
  userId: number[]; 
};