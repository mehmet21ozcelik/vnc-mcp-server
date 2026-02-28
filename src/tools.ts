import { Tool } from "@modelcontextprotocol/sdk/types.js";

export const tools: Tool[] = [
    {
        name: "vnc_connect",
        description: "Connect to a VNC server",
        inputSchema: {
            type: "object",
            properties: {
                host: { type: "string" },
                port: { type: "number", default: 5900 },
                password: { type: "string" },
                ssh: {
                    type: "object",
                    properties: {
                        user: { type: "string" },
                        password: { type: "string" },
                        key: { type: "string" },
                        port: { type: "number", default: 22 },
                    },
                    required: ["user"],
                },
            },
            required: ["host"],
        },
    },
    {
        name: "vnc_disconnect",
        description: "Disconnect from the VNC server",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "vnc_screenshot",
        description: "Capture a screenshot",
        inputSchema: {
            type: "object",
            properties: {
                format: { type: "string", enum: ["png", "jpeg"], default: "jpeg" },
                quality: { type: "number", default: 80 },
                region: {
                    type: "object",
                    properties: {
                        x: { type: "number" },
                        y: { type: "number" },
                        width: { type: "number" },
                        height: { type: "number" },
                    },
                },
                overlay: { type: "boolean", description: "Draw a coordinate grid (A1, B2...) to help with navigation" },
            },
        },
    },
    {
        name: "vnc_ocr_region",
        description: "Extract text from a specific region using OCR",
        inputSchema: {
            type: "object",
            properties: {
                x: { type: "number" },
                y: { type: "number" },
                width: { type: "number" },
                height: { type: "number" },
                lang: { type: "string", default: "eng" },
            },
            required: ["x", "y", "width", "height"],
        },
    },
    {
        name: "vnc_find_image",
        description: "Find a template image on the screen",
        inputSchema: {
            type: "object",
            properties: {
                template_base64: { type: "string" },
                tolerance: { type: "number", default: 10 },
                region: {
                    type: "object",
                    properties: {
                        x: { type: "number" },
                        y: { type: "number" },
                        width: { type: "number" },
                        height: { type: "number" },
                    },
                },
            },
            required: ["template_base64"],
        },
    },
    {
        name: "vnc_mouse_move",
        description: "Move the mouse",
        inputSchema: {
            type: "object",
            properties: { x: { type: "number" }, y: { type: "number" } },
            required: ["x", "y"],
        },
    },
    {
        name: "vnc_mouse_click",
        description: "Click the mouse",
        inputSchema: {
            type: "object",
            properties: {
                x: { type: "number" },
                y: { type: "number" },
                button: { type: "number", default: 1 },
            },
            required: ["x", "y"],
        },
    },
    {
        name: "vnc_mouse_double_click",
        description: "Double click the mouse",
        inputSchema: {
            type: "object",
            properties: { x: { type: "number" }, y: { type: "number" }, button: { type: "number", default: 1 } },
            required: ["x", "y"],
        },
    },
    {
        name: "vnc_mouse_scroll",
        description: "Scroll the mouse",
        inputSchema: {
            type: "object",
            properties: {
                direction: { type: "string", enum: ["up", "down", "left", "right"] },
                amount: { type: "number", default: 1 },
            },
            required: ["direction"],
        },
    },
    {
        name: "vnc_mouse_drag",
        description: "Perform a drag and drop",
        inputSchema: {
            type: "object",
            properties: {
                startX: { type: "number" },
                startY: { type: "number" },
                endX: { type: "number" },
                endY: { type: "number" },
                button: { type: "number", default: 1 },
            },
            required: ["startX", "startY", "endX", "endY"],
        },
    },
    {
        name: "vnc_get_pixel_color",
        description: "Get the color of a pixel",
        inputSchema: {
            type: "object",
            properties: { x: { type: "number" }, y: { type: "number" } },
            required: ["x", "y"],
        },
    },
    {
        name: "vnc_wait_for_change",
        description: "Wait until a region changes",
        inputSchema: {
            type: "object",
            properties: {
                x: { type: "number" },
                y: { type: "number" },
                width: { type: "number" },
                height: { type: "number" },
                timeout: { type: "number", default: 10000 },
            },
            required: ["x", "y", "width", "height"],
        },
    },
    {
        name: "vnc_get_screen_info",
        description: "Get screen resolution and OS hint",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "vnc_get_connection_health",
        description: "Get connection health metrics",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "vnc_key_tap",
        description: "Tap a key (e.g., 'Enter', 'C-c')",
        inputSchema: {
            type: "object",
            properties: { key: { type: "string" } },
            required: ["key"],
        },
    },
    {
        name: "vnc_type_string",
        description: "Type a string",
        inputSchema: {
            type: "object",
            properties: { text: { type: "string" } },
            required: ["text"],
        },
    },
    {
        name: "vnc_set_clipboard",
        description: "Set the remote clipboard",
        inputSchema: {
            type: "object",
            properties: { text: { type: "string" } },
            required: ["text"],
        },
    },
    {
        name: "vnc_system_command",
        description: "Execute a shell command in the background on the server",
        inputSchema: {
            type: "object",
            properties: {
                command: { type: "string", description: "The shell command to run" },
            },
            required: ["command"],
        },
    },
    {
        name: "vnc_get_clipboard",
        description: "Get the last captured clipboard text",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "vnc_execute_sequence",
        description: "Execute a sequence of input actions (move, click, type, key, wait) in a single call for higher speed",
        inputSchema: {
            type: "object",
            properties: {
                actions: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            type: { type: "string", enum: ["move", "click", "double_click", "key", "type", "wait"] },
                            x: { type: "number" },
                            y: { type: "number" },
                            button: { type: "number" },
                            key: { type: "string" },
                            text: { type: "string" },
                            ms: { type: "number" },
                        },
                        required: ["type"],
                    },
                },
            },
            required: ["actions"],
        },
    },
    {
        name: "vnc_launch_gui_app",
        description: "Launch a GUI application on the remote desktop (Linux focus)",
        inputSchema: {
            type: "object",
            properties: {
                app_command: { type: "string", description: "The command to run (e.g., 'google-chrome' or 'firefox')" },
                args: { type: "string", description: "Optional arguments" },
            },
            required: ["app_command"],
        },
    },
];

