import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from "@microsoft/signalr";
import { API_BASE_URL } from "../services/apiConfig";
import { getFreshAccessToken } from "../services/authSession";

export type ConnectionStatus = "disconnected" | "connecting" | "connected" | "reconnecting";

/** Waits 0, 2, 5, 10 seconds, then every 30 seconds — and never gives up. */
const retryDelay = (attempt: number) => [0, 2000, 5000, 10000][attempt] ?? 30000;

/**
 * One SignalR connection for the whole app. The server adds every connection to the user's
 * groups itself, so a reconnect cannot miss group messages; after a reconnect the app asks
 * the API for the messages it missed (see the "reconnected" listeners).
 */
export class SignalRService {
    private connection: HubConnection | null = null;
    private starting: Promise<void> | null = null;
    private stopped = true;
    private retryTimer: ReturnType<typeof setTimeout> | null = null;
    private readonly hubUrl = `${API_BASE_URL}/hubs/chat`;
    private readonly handlers = new Map<string, Set<(...args: any[]) => void>>();
    private readonly reconnectedListeners = new Set<() => void>();
    private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();
    private status: ConnectionStatus = "disconnected";

    private setStatus(status: ConnectionStatus) {
        this.status = status;
        this.statusListeners.forEach(listener => listener(status));
    }

    public getStatus = () => this.status;

    /** Calls the listener now and whenever the connection state changes. Returns an unsubscribe function. */
    public onStatus(listener: (status: ConnectionStatus) => void): () => void {
        this.statusListeners.add(listener);
        listener(this.status);
        return () => this.statusListeners.delete(listener);
    }

    /** Runs after the connection came back, so callers can fetch what they missed. */
    public onReconnected(listener: () => void): () => void {
        this.reconnectedListeners.add(listener);
        return () => this.reconnectedListeners.delete(listener);
    }

    private build(): HubConnection {
        const connection = new HubConnectionBuilder()
            .withUrl(this.hubUrl, { accessTokenFactory: getFreshAccessToken })
            .configureLogging(LogLevel.Warning)
            .withAutomaticReconnect({ nextRetryDelayInMilliseconds: ctx => retryDelay(ctx.previousRetryCount) })
            .build();

        // Handlers registered before the connection existed are attached now.
        this.handlers.forEach((callbacks, method) => callbacks.forEach(cb => connection.on(method, cb)));

        connection.onreconnecting(() => this.setStatus("reconnecting"));
        connection.onreconnected(() => {
            this.setStatus("connected");
            this.reconnectedListeners.forEach(listener => listener());
        });
        // Automatic reconnect gave up or the server closed the connection: start over unless we stopped on purpose.
        connection.onclose(() => {
            if (this.stopped) {
                this.setStatus("disconnected");
                return;
            }
            this.setStatus("reconnecting");
            this.scheduleRestart(0);
        });
        return connection;
    }

    private scheduleRestart(attempt: number) {
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(async () => {
            this.retryTimer = null;
            if (this.stopped) return;
            try {
                await this.connect();
                this.reconnectedListeners.forEach(listener => listener());
            } catch {
                this.scheduleRestart(attempt + 1);
            }
        }, retryDelay(attempt));
    }

    private async connect() {
        if (!this.connection) this.connection = this.build();
        if (this.connection.state === HubConnectionState.Disconnected) {
            this.setStatus(this.status === "reconnecting" ? "reconnecting" : "connecting");
            await this.connection.start();
        }
        this.setStatus("connected");
    }

    /** Safe to call many times: every caller waits for the same start. */
    public startConnection(): Promise<void> {
        this.stopped = false;
        if (this.connection?.state === HubConnectionState.Connected) return Promise.resolve();
        if (!this.starting) {
            this.starting = this.connect()
                .catch(err => {
                    console.warn("SignalR bağlantısı kurulamadı, yeniden denenecek.", err);
                    this.setStatus("reconnecting");
                    this.scheduleRestart(1);
                })
                .finally(() => {
                    this.starting = null;
                });
        }
        return this.starting;
    }

    public async joinGroup(groupId: number) {
        await this.startConnection();
        await this.invoke("JoinGroup", groupId);
    }

    /** Listens for a server event; survives reconnects and new connections. */
    public on(methodName: string, callback: (...args: any[]) => void) {
        if (!this.handlers.has(methodName)) this.handlers.set(methodName, new Set());
        this.handlers.get(methodName)!.add(callback);
        this.connection?.on(methodName, callback);
    }

    public off(methodName: string, callback?: (...args: any[]) => void) {
        if (callback) {
            this.handlers.get(methodName)?.delete(callback);
            this.connection?.off(methodName, callback);
        } else {
            this.handlers.delete(methodName);
            this.connection?.off(methodName);
        }
    }

    /** Waits for the connection; returns undefined when the call failed. */
    public async invoke<T = any>(methodName: string, ...args: any[]): Promise<T | undefined> {
        try {
            return await this.invokeOrThrow<T>(methodName, ...args);
        } catch (err) {
            console.warn(`${methodName} çağrısı başarısız:`, err);
            return undefined;
        }
    }

    /** Like invoke, but passes the server's error on (e.g. "blocked"). */
    public async invokeOrThrow<T = any>(methodName: string, ...args: any[]): Promise<T> {
        await this.startConnection();
        if (!this.connection || this.connection.state !== HubConnectionState.Connected) {
            throw new Error("not-connected");
        }
        return await this.connection.invoke<T>(methodName, ...args);
    }

    /** Fire-and-forget events such as "typing"; dropped while offline. */
    public send(methodName: string, ...args: any[]) {
        if (this.connection?.state === HubConnectionState.Connected) {
            this.connection.send(methodName, ...args).catch(() => undefined);
        }
    }

    public async stopConnection() {
        this.stopped = true;
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = null;
        const connection = this.connection;
        this.connection = null;
        if (connection) await connection.stop();
        this.setStatus("disconnected");
    }
}

const hubService = new SignalRService();
export default hubService;
