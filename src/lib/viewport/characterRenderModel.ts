import type { Mat4d, Vec2d } from "wgpu-matrix";
import type { Character } from "../character/Character.svelte";
import type { CharacterImage } from "../character/CharacterImage.svelte";
import type { Camera } from "./Camera.svelte";


export type Rect = {
    x: number,
    y: number,
    width: number,
    height: number,
};

export type RectPx = Rect;

export type CharacterRenderItem = {
    image: CharacterImage | null,
    flippedHorizontally: boolean,
    quadMeters: Rect,
    opacity: number,
};

export type GridlineRenderItem = {
    orientation: "x" | "y",
    offsetPx: number,
    coordMeters: number,
    weight: "light" | "strong" | "origin",
};

export type CharacterRenderFrame = {
    widthPx: number,
    heightPx: number,
    viewProjMat: Mat4d,
    screenToClipMat: Mat4d,
    gridlineStepMeters: number,
    editAnchorPx: Vec2d | null,
    gridlines: GridlineRenderItem[],
    items: CharacterRenderItem[],
};

export type CharacterProjectionOverride = {
    character: Character,
    projectedHeightMeters: number,
    centerXMeters: number,
    centerProjectedYMeters: number,
};

const EDIT_MUTED_OPACITY = 0.3333333;
const TARGET_GRIDLINE_STEP_PX = 144;

export const buildCharacterRenderFrame = ({
    characters,
    positionsX,
    camera,
    editingCharacter,
    projectionOverride = null,
}: {
    characters: Character[],
    positionsX: number[],
    camera: Camera,
    editingCharacter: Character | null,
    projectionOverride?: CharacterProjectionOverride | null,
}): CharacterRenderFrame => {
    const {width: widthPx, height: heightPx} = camera.viewportDimsPx;
    const {viewProjMat, screenToClipMat} = camera;
    const gridlineStepMeters = 2 ** Math.round(-Math.log2(camera.scalePxPerMeter / TARGET_GRIDLINE_STEP_PX));
    const gridlines = buildGridlines({
        camera,
        widthPx,
        heightPx,
        gridlineStepMeters,
    });
    let editAnchorPx: Vec2d | null = null;
    const items = characters.map((character, index) => {
        const override = projectionOverride?.character === character ? projectionOverride : null;
        const heightMeters = override?.projectedHeightMeters ?? character.scaleFac;
        const widthMeters = heightMeters * character.aspect;
        const leftMeters = override === null ? positionsX[index] : override.centerXMeters - widthMeters * 0.5;
        const bottomMeters = override === null
            ? -character.anchor.y * heightMeters
            : override.centerProjectedYMeters - heightMeters * 0.5;
        const quadMeters = {
            x: leftMeters,
            y: bottomMeters + heightMeters,
            width: widthMeters,
            height: -heightMeters,
        };
        if (editingCharacter === character) {
            editAnchorPx = camera.worldToScreen(
                leftMeters + character.anchor.x * widthMeters,
                bottomMeters + character.anchor.y * heightMeters,
            );
        }
        const mutedByEditMode = editingCharacter !== null && editingCharacter !== character;

        return {
            image: character.image,
            flippedHorizontally: character.image?.flippedHorizontally ?? false,
            quadMeters,
            opacity: mutedByEditMode ? EDIT_MUTED_OPACITY : 1,
        };
    });

    return {
        widthPx,
        heightPx,
        viewProjMat,
        screenToClipMat,
        gridlineStepMeters,
        editAnchorPx,
        gridlines,
        items: items.toReversed(),
    };
};

const buildGridlines = ({
    camera,
    widthPx,
    heightPx,
    gridlineStepMeters,
}: {
    camera: Camera,
    widthPx: number,
    heightPx: number,
    gridlineStepMeters: number,
}) => {
    const gridlines: GridlineRenderItem[] = [];
    if (widthPx <= 0 || heightPx <= 0) return gridlines;

    const [left, top] = camera.screenToWorld(0, 0);
    const [right, bottom] = camera.screenToWorld(widthPx, heightPx);
    let xMeters = Math.floor(left / gridlineStepMeters) * gridlineStepMeters;
    while (xMeters < right) {
        gridlines.push({
            orientation: "x",
            offsetPx: camera.worldToScreen(xMeters, 0)[0],
            coordMeters: xMeters,
            weight: "light",
        });
        xMeters += gridlineStepMeters;
    }

    let yMeters = Math.floor(bottom / gridlineStepMeters) * gridlineStepMeters;
    while (yMeters < top) {
        gridlines.push({
            orientation: "y",
            offsetPx: camera.worldToScreen(0, yMeters)[1],
            coordMeters: yMeters,
            weight: Math.abs(yMeters) < 1e-4 ? "origin" : "strong",
        });
        yMeters += gridlineStepMeters;
    }

    return gridlines;
};
