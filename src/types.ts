export interface VncConfig {
    host: string;
    port?: number;
    password?: string;
    ssh?: {
        user: string;
        password?: string;
        key?: string;
        port?: number;
    };
}

export interface SecurityRule {
    allow: string[];
    deny: string[];
}

export interface ScreenshotArgs {
    format?: "png" | "jpeg";
    quality?: number;
    region?: { x: number; y: number; width: number; height: number };
    overlay?: boolean;
}

export interface OcrArgs {
    x: number;
    y: number;
    width: number;
    height: number;
    lang?: string;
}

export interface FindImageArgs {
    template_base64: string;
    tolerance?: number;
    region?: { x: number; y: number; width: number; height: number };
}

export type SequenceAction =
    | { type: "move"; x: number; y: number }
    | { type: "click"; x: number; y: number; button?: number }
    | { type: "double_click"; x: number; y: number; button?: number }
    | { type: "key"; key: string }
    | { type: "type"; text: string }
    | { type: "wait"; ms: number };

export interface SequenceArgs {
    actions: SequenceAction[];
}
