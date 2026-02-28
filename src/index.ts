import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
    CallToolRequestSchema,
    ListToolsRequestSchema,
    CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";

import { VncManager } from "./vnc_manager.js";
import { tools } from "./tools.js";

class VncMcpServer {
    private server: Server;
    private vnc: VncManager;

    constructor() {
        this.vnc = new VncManager();
        this.server = new Server(
            {
                name: "vnc-mcp-server",
                version: "1.2.0",
            },
            {
                capabilities: {
                    tools: {},
                },
            }
        );

        this.setupHandlers();
    }

    private setupHandlers() {
        this.server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

        this.server.setRequestHandler(CallToolRequestSchema, async (request): Promise<CallToolResult> => {
            const { name, arguments: args } = request.params;
            try {
                switch (name) {
                    case "vnc_connect": return await this.vnc.handleConnect(args as any);
                    case "vnc_disconnect": return await this.vnc.handleDisconnect();
                    case "vnc_screenshot": return await this.vnc.handleScreenshot(args as any);
                    case "vnc_ocr_region": return await this.vnc.handleOcrRegion(args as any);
                    case "vnc_find_image": return await this.vnc.handleFindImage(args as any);
                    case "vnc_mouse_move": return await this.vnc.handleMouseMove(args as any);
                    case "vnc_mouse_click": return await this.vnc.handleMouseClick(args as any);
                    case "vnc_mouse_double_click": return await this.vnc.handleMouseDoubleClick(args as any);
                    case "vnc_mouse_scroll": return await this.vnc.handleMouseScroll(args as any);
                    case "vnc_mouse_drag": return await this.vnc.handleMouseDrag(args as any);
                    case "vnc_get_pixel_color": return await this.vnc.handleGetPixelColor(args as any);
                    case "vnc_wait_for_change": return await this.vnc.handleWaitForChange(args as any);
                    case "vnc_get_screen_info": return await this.vnc.handleGetScreenInfo();
                    case "vnc_get_connection_health": return await this.vnc.handleGetConnectionHealth();
                    case "vnc_key_tap": return await this.vnc.handleKeyTap(args as any);
                    case "vnc_type_string": return await this.vnc.handleTypeString(args as any);
                    case "vnc_set_clipboard": return await this.vnc.handleSetClipboard(args as any);
                    case "vnc_get_clipboard": return await this.vnc.handleGetClipboard();
                    case "vnc_system_command": return await this.vnc.handleSystemCommand(args as any);
                    case "vnc_execute_sequence": return await this.vnc.handleExecuteSequence(args as any);
                    case "vnc_launch_gui_app": return await this.vnc.handleLaunchGuiApp(args as any);
                    default: throw new Error(`Unknown tool: ${name}`);
                }
            } catch (error: any) {
                return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
            }
        });
    }

    async run() {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        console.error("VNC MCP server running");

        // Auto-connect check
        if (process.env.VNC_HOST) {
            console.error(`Auto-connecting to ${process.env.VNC_HOST}...`);
            await this.vnc.handleConnect({
                host: process.env.VNC_HOST,
                port: parseInt(process.env.VNC_PORT || "5900"),
                password: process.env.VNC_PASSWORD
            });
        }
    }
}

const server = new VncMcpServer();
server.run().catch(console.error);

