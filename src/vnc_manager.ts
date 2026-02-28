import { createRequire } from "module";
import sharp from "sharp";
import { createWorker } from "tesseract.js";
import { exec } from "child_process";
import { promisify } from "util";
import { Client as SshClient } from "ssh2";
import { VncConfig, ScreenshotArgs, OcrArgs, FindImageArgs, SequenceArgs } from "./types.js";
import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

const execAsync = promisify(exec);
const require = createRequire(import.meta.url);
const rfb = require("rfb2");

export class VncManager {
    public client: any = null;
    public sshClient: SshClient | null = null;
    public width: number = 0;
    public height: number = 0;
    public isConnected: boolean = false;
    private lastClipboardText: string = "";
    private framebuffer: Buffer | null = null;

    private securityMap: Record<string, { allow: string[], deny: string[] }> = {
        linux: {
            allow: (process.env.LINUX_ALLOWED_COMMANDS || "").split(",").filter(Boolean),
            deny: (process.env.LINUX_DENIED_COMMANDS || "rm -rf,rm -f,shred,mkfs,:(){ :|:& };:").split(",")
        },
        win32: {
            allow: (process.env.WIN_ALLOWED_COMMANDS || "").split(",").filter(Boolean),
            deny: (process.env.WIN_DENIED_COMMANDS || "del,format,rd,sfc,attrib").split(",")
        },
        darwin: {
            allow: (process.env.MAC_ALLOWED_COMMANDS || "").split(",").filter(Boolean),
            deny: (process.env.MAC_DENIED_COMMANDS || "rm -rf,rm -f").split(",")
        }
    };

    private async refreshScreen() {
        if (!this.isConnected) return;
        return new Promise<void>((resolve) => {
            this.client.requestUpdate(false, 0, 0, this.width, this.height);
            setTimeout(resolve, 300);
        });
    }

    async handleConnect(config: VncConfig): Promise<CallToolResult> {
        if (this.client) this.client.end();
        if (this.sshClient) this.sshClient.end();

        return new Promise(async (resolve) => {
            let vncReady = false;
            let sshReady = !config.ssh;

            const checkReady = () => {
                if (vncReady && sshReady) {
                    this.client.requestUpdate(false, 0, 0, this.width, this.height);
                    resolve({ content: [{ type: "text" as const, text: `Connected (Shared). Res: ${this.width}x${this.height}${config.ssh ? " + SSH Ready" : ""}` }] });
                }
            };

            try {
                this.client = rfb.createConnection({
                    host: config.host,
                    port: config.port || 5900,
                    password: config.password || "",
                    shared: true
                });

                if (config.ssh) {
                    this.sshClient = new SshClient();
                    this.sshClient.on("ready", () => {
                        sshReady = true;
                        checkReady();
                    }).on("error", (err) => {
                        console.error("SSH Error:", err.message);
                        if (!vncReady) resolve({ content: [{ type: "text" as const, text: `SSH Error: ${err.message}` }], isError: true });
                    }).connect({
                        host: config.host,
                        port: config.ssh.port || 22,
                        username: config.ssh.user,
                        password: config.ssh.password,
                        privateKey: config.ssh.key,
                        readyTimeout: 5000
                    });
                }

                const connectionTimeout = setTimeout(() => {
                    if (!vncReady || (config.ssh && !sshReady)) {
                        this.client?.end();
                        this.sshClient?.end();
                        resolve({ content: [{ type: "text" as const, text: "Connection Timeout (VNC/SSH)" }], isError: true });
                    }
                }, 15000);

                this.client.on("connect", () => {
                    vncReady = true;
                    this.isConnected = true;
                    this.width = this.client.width;
                    this.height = this.client.height;
                    const bpp = this.client.bpp / 8;
                    this.framebuffer = Buffer.alloc(this.width * this.height * bpp);

                    this.client.on("rect", (rect: any) => {
                        if (rect.data && this.framebuffer) {
                            const currentBpp = this.client.bpp / 8;
                            for (let j = 0; j < rect.height; j++) {
                                const srcOffset = j * rect.width * currentBpp;
                                const destOffset = ((rect.y + j) * this.width + rect.x) * currentBpp;
                                rect.data.copy(this.framebuffer, destOffset, srcOffset, srcOffset + rect.width * currentBpp);
                            }
                        }
                    });
                    checkReady();
                });

                this.client.on("error", (err: any) => {
                    this.isConnected = false;
                    resolve({ content: [{ type: "text" as const, text: `VNC Error: ${err.message}` }], isError: true });
                });
            } catch (err: any) {
                resolve({ content: [{ type: "text" as const, text: `Fatal: ${err.message}` }], isError: true });
            }
        });
    }
    
    async handleDisconnect(): Promise<CallToolResult> {
        if (this.client) this.client.end();
        if (this.sshClient) this.sshClient.end();
        this.isConnected = false;
        return { content: [{ type: "text" as const, text: "Disconnected" }] };
    }

    async handleScreenshot(args: ScreenshotArgs): Promise<CallToolResult> {
        if (!this.isConnected || !this.framebuffer) throw new Error("Not connected");
        await this.refreshScreen();

        const bpp = this.client.bpp / 8;
        let image = sharp(this.framebuffer, {
            raw: { width: this.width, height: this.height, channels: bpp as any }
        });

        if (args.overlay) {
            const cols = 10, rows = 10;
            const cellW = this.width / cols, cellH = this.height / rows;
            let svg = `<svg width="${this.width}" height="${this.height}">`;
            for (let i = 1; i < cols; i++) svg += `<line x1="${i * cellW}" y1="0" x2="${i * cellW}" y2="${this.height}" stroke="red" stroke-opacity="0.5"/>`;
            for (let i = 1; i < rows; i++) svg += `<line x1="0" y1="${i * cellH}" x2="${this.width}" y2="${i * cellH}" stroke="red" stroke-opacity="0.5"/>`;
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const label = String.fromCharCode(65 + c) + (r + 1);
                    svg += `<text x="${c * cellW + 2}" y="${r * cellH + 12}" fill="red" font-size="10">${label}</text>`;
                }
            }
            svg += `</svg>`;
            image = image.composite([{ input: Buffer.from(svg), top: 0, left: 0 }]);
        }

        if (args.region) {
            image = image.extract({ left: args.region.x, top: args.region.y, width: args.region.width, height: args.region.height });
        }

        const buffer = args.format === "png" ? await image.png().toBuffer() : await image.jpeg({ quality: args.quality || 80 }).toBuffer();
        return {
            content: [
                { type: "text" as const, text: "Screenshot captured" },
                { type: "image" as const, data: buffer.toString("base64"), mimeType: `image/${args.format || "jpeg"}` }
            ]
        };
    }

    async handleOcrRegion(args: OcrArgs): Promise<CallToolResult> {
        if (!this.isConnected || !this.framebuffer) throw new Error("Not connected");
        await this.refreshScreen();
        const image = sharp(this.framebuffer, { raw: { width: this.width, height: this.height, channels: (this.client.bpp / 8) as any } })
            .extract({ left: args.x, top: args.y, width: args.width, height: args.height });
        const buffer = await image.png().toBuffer();
        const worker = await createWorker(args.lang || "eng");
        const { data: { text } } = await worker.recognize(buffer);
        await worker.terminate();
        return { content: [{ type: "text" as const, text: `OCR:\n${text}` }] };
    }

    async handleFindImage(args: FindImageArgs): Promise<CallToolResult> {
        if (!this.isConnected || !this.framebuffer) throw new Error("Not connected");
        await this.refreshScreen();
        const tolerance = args.tolerance ?? 10;
        const templateBuffer = Buffer.from(args.template_base64, "base64");
        const { data: tData, info: tInfo } = await sharp(templateBuffer).raw().toBuffer({ resolveWithObject: true });
        const bpp = this.client.bpp / 8;
        const screenWidth = this.width;
        const startX = args.region?.x ?? 0, startY = args.region?.y ?? 0;
        const endX = (args.region ? (args.region.x + args.region.width) : screenWidth) - tInfo.width;
        const endY = (args.region ? (args.region.y + args.region.height) : this.height) - tInfo.height;
        for (let y = startY; y <= endY; y++) {
            for (let x = startX; x <= endX; x++) {
                let match = true;
                for (let ty = 0; ty < tInfo.height; ty += 2) {
                    for (let tx = 0; tx < tInfo.width; tx += 2) {
                        const sIdx = ((y + ty) * screenWidth + (x + tx)) * bpp;
                        const tIdx = (ty * tInfo.width + tx) * (tInfo.channels);
                        for (let i = 0; i < 3; i++) if (Math.abs(this.framebuffer![sIdx + i] - tData[tIdx + i]) > tolerance) { match = false; break; }
                        if (!match) break;
                    }
                    if (!match) break;
                }
                if (match) return { content: [{ type: "text" as const, text: `Found at ${x},${y}` }] };
            }
        }
        return { content: [{ type: "text" as const, text: "Not found" }] };
    }

    async handleMouseMove(args: { x: number; y: number }): Promise<CallToolResult> {
        if (!this.isConnected) throw new Error("Not connected");
        this.client.pointerEvent(args.x, args.y, 0);
        return { content: [{ type: "text" as const, text: `Moved to ${args.x},${args.y}` }] };
    }

    async handleMouseClick(args: { x: number; y: number; button: number }): Promise<CallToolResult> {
        if (!this.isConnected) throw new Error("Not connected");
        this.client.pointerEvent(args.x, args.y, args.button);
        this.client.pointerEvent(args.x, args.y, 0);
        return { content: [{ type: "text" as const, text: "Clicked" }] };
    }

    async handleMouseDoubleClick(args: { x: number; y: number; button: number }): Promise<CallToolResult> {
        if (!this.isConnected) throw new Error("Not connected");
        const b = args.button || 1;
        this.client.pointerEvent(args.x, args.y, b); this.client.pointerEvent(args.x, args.y, 0);
        this.client.pointerEvent(args.x, args.y, b); this.client.pointerEvent(args.x, args.y, 0);
        return { content: [{ type: "text" as const, text: "Double clicked" }] };
    }

    async handleMouseScroll(args: { direction: "up" | "down" | "left" | "right"; amount: number }): Promise<CallToolResult> {
        if (!this.isConnected) throw new Error("Not connected");
        const map: any = { up: 8, down: 16, left: 32, right: 64 };
        const b = map[args.direction];
        for (let i = 0; i < (args.amount || 1); i++) {
            this.client.pointerEvent(this.client.x || 0, this.client.y || 0, b);
            this.client.pointerEvent(this.client.x || 0, this.client.y || 0, 0);
        }
        return { content: [{ type: "text" as const, text: `Scrolled ${args.direction}` }] };
    }

    async handleMouseDrag(args: { startX: number; startY: number; endX: number; endY: number; button: number }): Promise<CallToolResult> {
        if (!this.isConnected) throw new Error("Not connected");
        const b = args.button || 1;
        this.client.pointerEvent(args.startX, args.startY, b);
        this.client.pointerEvent(args.endX, args.endY, b);
        this.client.pointerEvent(args.endX, args.endY, 0);
        return { content: [{ type: "text" as const, text: "Dragged" }] };
    }

    async handleGetPixelColor(args: { x: number; y: number }): Promise<CallToolResult> {
        if (!this.framebuffer) throw new Error("No FB");
        const bpp = this.client.bpp / 8;
        const idx = (args.y * this.width + args.x) * bpp;
        const b = this.framebuffer[idx], g = this.framebuffer[idx + 1], r = this.framebuffer[idx + 2];
        const hex = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
        return { content: [{ type: "text" as const, text: `Color: ${hex}` }] };
    }

    async handleWaitForChange(args: { x: number; y: number; width: number; height: number; timeout: number }): Promise<CallToolResult> {
        return new Promise((resolve) => {
            let done = false;
            const timer = setTimeout(() => { if (!done) { done = true; resolve({ content: [{ type: "text" as const, text: "Timeout" }] }); } }, args.timeout || 10000);
            this.client.once("rect", () => { if (!done) { done = true; clearTimeout(timer); resolve({ content: [{ type: "text" as const, text: "Changed" }] }); } });
        });
    }

    async handleGetScreenInfo(): Promise<CallToolResult> {
        if (!this.isConnected) return { content: [{ type: "text" as const, text: "Not connected" }] };
        const osHint = this.detectVncOsHint();
        return { content: [{ type: "text" as const, text: `Resolution: ${this.width}x${this.height}\nOS Hint: ${osHint}\nSSH Connected: ${!!this.sshClient}` }] };
    }

    async handleGetConnectionHealth(): Promise<CallToolResult> {
        if (!this.isConnected) return { content: [{ type: "text" as const, text: "Disconnected" }], isError: true };
        const startTime = Date.now();
        await this.refreshScreen();
        const latency = Date.now() - startTime;
        return { content: [{ type: "text" as const, text: `VNC: Connected\nLatency: ${latency}ms\nResolution: ${this.width}x${this.height}\nSSH: ${!!this.sshClient ? 'Connected' : 'Not connected'}` }] };
    }

    private detectVncOsHint(): string {
        if (!this.client) return "Unknown";
        // Try to detect OS from framebuffer or client properties
        // Windows: Often has specific resolution patterns or could be detected from framebuffer characteristics
        // macOS: Often has retina displays with specific resolutions
        // Linux: Default X11 resolution patterns
        const width = this.width;
        const height = this.height;
        
        // Common Windows resolutions
        if ((width === 1920 && height === 1080) || (width === 1366 && height === 768) || (width === 1280 && height === 720)) {
            return "Windows (likely)";
        }
        // Common macOS retina resolutions
        if ((width === 2560 && height === 1440) || (width === 2880 && height === 1800) || (width === 3072 && height === 1920)) {
            return "macOS (likely)";
        }
        return "Linux/Unknown";
    }

    async handleKeyTap(args: { key: string }): Promise<CallToolResult> {
        if (!this.isConnected) throw new Error("Not connected");
        const parts = args.key.split("-"), key = parts.pop()!, modifiers = parts;
        const modMap: any = { C: 0xffe3, M: 0xffe9, S: 0xffe1 };
        for (const m of modifiers) if (modMap[m]) this.client.keyEvent(modMap[m], 1);
        const sym = this.mapToKeysym(key);
        this.client.keyEvent(sym, 1); this.client.keyEvent(sym, 0);
        for (const m of [...modifiers].reverse()) if (modMap[m]) this.client.keyEvent(modMap[m], 0);
        return { content: [{ type: "text" as const, text: `Tapped ${args.key}` }] };
    }

    async handleTypeString(args: { text: string }): Promise<CallToolResult> {
        if (!this.isConnected) throw new Error("Not connected");
        for (const c of args.text) { const sym = c.charCodeAt(0); this.client.keyEvent(sym, 1); this.client.keyEvent(sym, 0); }
        return { content: [{ type: "text" as const, text: `Typed ${args.text}` }] };
    }

    async handleSetClipboard(args: { text: string }): Promise<CallToolResult> {
        if (!this.isConnected) throw new Error("Not connected");
        this.client.updateClipboard(args.text);
        return { content: [{ type: "text" as const, text: "Clipboard set" }] };
    }

    async handleGetClipboard(): Promise<CallToolResult> {
        return { content: [{ type: "text" as const, text: this.lastClipboardText || "Empty" }] };
    }

    async handleSystemCommand(args: { command: string }): Promise<CallToolResult> {
        const platform = process.platform;
        const config = this.securityMap[platform] || { allow: [], deny: [] };
        const cmd = args.command.trim();
        const isDenied = config.deny.some(blocked => cmd.toLowerCase().includes(blocked.toLowerCase().trim()));
        const isAllowed = config.allow.length === 0 || config.allow.some(perm => cmd.toLowerCase().startsWith(perm.toLowerCase().trim()));
        if (isDenied || !isAllowed) return { content: [{ type: "text" as const, text: "🛡️ Security Error" }], isError: true };
        if (this.sshClient) {
            return new Promise((resolve) => {
                this.sshClient!.exec(cmd, (err, stream) => {
                    if (err) return resolve({ content: [{ type: "text" as const, text: err.message }], isError: true });
                    let s = "", e = "";
                    stream.on("data", (d: any) => s += d).stderr.on("data", (d: any) => e += d).on("close", () => resolve({ content: [{ type: "text" as const, text: s + e }] }));
                });
            });
        }
        const { stdout, stderr } = await execAsync(cmd);
        return { content: [{ type: "text" as const, text: stdout + stderr }] };
    }

    async handleExecuteSequence(args: SequenceArgs): Promise<CallToolResult> {
        for (const a of args.actions) {
            if (a.type === "move") this.client.pointerEvent(a.x, a.y, 0);
            else if (a.type === "click") { this.client.pointerEvent(a.x, a.y, a.button || 1); this.client.pointerEvent(a.x, a.y, 0); }
            else if (a.type === "double_click") { const b = a.button || 1; this.client.pointerEvent(a.x, a.y, b); this.client.pointerEvent(a.x, a.y, 0); this.client.pointerEvent(a.x, a.y, b); this.client.pointerEvent(a.x, a.y, 0); }
            else if (a.type === "key") await this.handleKeyTap({ key: a.key });
            else if (a.type === "type") await this.handleTypeString({ text: a.text });
            else if (a.type === "wait") await new Promise(r => setTimeout(r, a.ms));
        }
        return { content: [{ type: "text" as const, text: "Done" }] };
    }

    async handleLaunchGuiApp(args: { app_command: string; args?: string }): Promise<CallToolResult> {
        return await this.handleSystemCommand({ command: `DISPLAY=:0 ${args.app_command} ${args.args || ""} &` });
    }

    private mapToKeysym(key: string): number {
        if (key.length === 1) return key.charCodeAt(0);
        const map: any = { Enter: 0xff0d, Tab: 0xff09, Backspace: 0xff08, Escape: 0xff1b, Space: 0x0020, ArrowUp: 0xff52, ArrowDown: 0xff54, ArrowLeft: 0xff51, ArrowRight: 0xff53 };
        return map[key] || key.charCodeAt(0);
    }
}

