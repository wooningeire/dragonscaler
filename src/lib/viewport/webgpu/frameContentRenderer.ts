import type { CharacterRenderFrame } from "../characterRenderModel";
import { IMAGE_TINT, PLACEHOLDER_COLOR } from "./constants";
import type { WebGpuLineRenderer } from "./GpuLineRenderer";
import type { GpuQuadPipelineManager } from "./GpuQuadPipelineManager";
import type { LineVertexRange, TextureResource } from "./types";
import { withOpacity } from "./utils";

export const drawCharacterImageQuads = ({
    pass,
    frame,
    characterTextures,
    quadRenderer,
}: {
    pass: GPURenderPassEncoder,
    frame: CharacterRenderFrame,
    characterTextures: TextureResource[],
    quadRenderer: GpuQuadPipelineManager,
}) => {
    for (const [index, item] of frame.items.entries()) {
        quadRenderer.drawTextureQuad(
            pass,
            index,
            item.quadMeters,
            characterTextures[index],
            withOpacity(item.image === null ? PLACEHOLDER_COLOR : IMAGE_TINT, item.opacity),
            {
                worldSpace: true,
                flipX: item.flippedHorizontally,
            },
        );
    }
};

export const drawFrameContent = ({
    pass,
    frame,
    characterTextures,
    gridLabels,
    quadRenderer,
    gridQuadRenderer,
    gridLineRenderer,
    anchorRenderer,
    gridLineRange,
    anchorRange,
}: {
    pass: GPURenderPassEncoder,
    frame: CharacterRenderFrame,
    characterTextures: TextureResource[],
    gridLabels: {offsetPx: number, texture: TextureResource}[],
    quadRenderer: GpuQuadPipelineManager,
    gridQuadRenderer: GpuQuadPipelineManager,
    gridLineRenderer: WebGpuLineRenderer,
    anchorRenderer: WebGpuLineRenderer,
    gridLineRange: LineVertexRange,
    anchorRange: LineVertexRange,
}) => {
    drawCharacterImageQuads({pass, frame, characterTextures, quadRenderer});
    anchorRenderer.drawRange(pass, anchorRange);

    gridLineRenderer.drawRange(pass, gridLineRange);
    for (const [index, {offsetPx, texture}] of gridLabels.entries()) {
        gridQuadRenderer.drawTextureQuad(
            pass,
            index,
            {
                x: 8,
                y: offsetPx + 8,
                width: texture.widthPx,
                height: texture.heightPx,
            },
            texture,
            IMAGE_TINT,
        );
    }
};
