import type { GridlineRenderItem } from "../characterRenderModel";
import type { TextTextureSpec } from "./types";

const GRIDLINE_LABEL_FONT = "14px Belanosima, sans-serif";
const GRIDLINE_LABEL_COLOR = "rgba(52, 74, 47, 0.68)";

export const loadGridlineFont = async () => {
    if (!("fonts" in document)) return;

    try {
        await document.fonts.load(GRIDLINE_LABEL_FONT);
    } catch {
        // Grid labels can use the fallback font.
    }
};

export const gridlineTextSpec = (gridline: GridlineRenderItem): TextTextureSpec => {
    const text = `${formatMeters(gridline.coordMeters)} m`;
    const widthPx = Math.max(
        48,
        Math.ceil(measureTextWidthPx(GRIDLINE_LABEL_FONT, text)) + 16,
    );
    const heightPx = 28;

    return {
        cacheKey: `grid:${text}`,
        widthPx,
        heightPx,
        draw: context => {
            context.font = GRIDLINE_LABEL_FONT;
            context.fillStyle = GRIDLINE_LABEL_COLOR;
            context.textBaseline = "top";
            context.fillText(text, 8, 6);
        },
    };
};

let textMeasureContext: CanvasRenderingContext2D | null = null;

const measureTextWidthPx = (
    font: string,
    text: string,
) => {
    if (typeof document === "undefined") return text.length * 16;

    if (textMeasureContext === null) {
        const canvas = document.createElement("canvas");
        textMeasureContext = canvas.getContext("2d");
    }

    if (textMeasureContext === null) return text.length * 16;

    textMeasureContext.font = font;
    return textMeasureContext.measureText(text).width;
};

const formatMeters = (value: number) => Number(value.toFixed(4)).toString();
