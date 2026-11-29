import { mat4d, vec2d, vec3d, type Mat4d } from "wgpu-matrix";
import type { Character } from "../character/Character.svelte";
import type { CharacterImage } from "../character/CharacterImage.svelte";
import type { IdentitySummary } from "../character/Identity";
import type { Point } from "../character/measurement/Point";
import type { Camera } from "./Camera.svelte";


export type Rect = {
    x: number,
    y: number,
    width: number,
    height: number,
};

export type RectPx = Rect;

export type CharacterRenderItem = {
    character: Character,
    image: CharacterImage | null,
    flippedHorizontally: boolean,
    name: string,
    owners: IdentitySummary[],
    quadMeters: Rect,
    rectPx: RectPx,
    imageToScreenMat: Mat4d,
    measurementLines: CharacterMeasurementRenderItem[],
    /** @deprecated Use measurementLines. */
    baselinePoints: Point[],
    shoulderY: number | null,
    nameplateReferenceHeightPx: number,
    aspect: number,
    opacity: number,
    baselineOpacity: number,
    labelOpacity: number,
    mutedByEditMode: boolean,
    editing: boolean,
};

export type CharacterMeasurementRenderItem = {
    measurementId: string,
    points: Point[],
    isReference: boolean,
    isToShoulder: boolean,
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
    gridlinesOnTop: boolean,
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
const BASELINE_OPACITY = 0.3333333;
const LABEL_TARGET_SCALE_PX = 96;
const TARGET_GRIDLINE_STEP_PX = 144;

export const buildCharacterRenderFrame = ({
    characters,
    positionsX,
    camera,
    editingCharacter,
    selectedCharacter = null,
    projectionOverride = null,
    gridlinesOnTop = false,
}: {
    characters: Character[],
    positionsX: number[],
    camera: Camera,
    editingCharacter: Character | null,
    selectedCharacter?: Character | null,
    projectionOverride?: CharacterProjectionOverride | null,
    gridlinesOnTop?: boolean,
}): CharacterRenderFrame => {
    const {width: widthPx, height: heightPx} = camera.viewportDimsPx;
    const {viewProjMat, screenToClipMat, worldToScreenMat} = camera;
    const gridlineStepMeters = 2 ** Math.round(-Math.log2(camera.scalePxPerMeter / TARGET_GRIDLINE_STEP_PX));
    const gridlines = buildGridlines({
        camera,
        widthPx,
        heightPx,
        gridlineStepMeters,
    });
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
        const imageToScreenMat = mat4d.scale(
            mat4d.translate(worldToScreenMat, [leftMeters, bottomMeters, 0]),
            [heightMeters, heightMeters, 1],
        );
        const [x, y] = vec2d.transformMat4([0, 1], imageToScreenMat);
        const [width, height] = vec3d.transformMat4Upper3x3([character.aspect, -1, 0], imageToScreenMat);
        const mutedByEditMode = editingCharacter !== null && editingCharacter !== character;
        const editing = editingCharacter === character;
        const selected = selectedCharacter === character;
        const showAllMeasurements = editing || selected;
        const measurementLines = character.measurements
            .filter(measurement => (
                showAllMeasurements
                || measurement.id === character.referenceMeasurementId
                || measurement.id === character.shoulderMeasurementId
            ))
            .map(measurement => {
                const isReference = measurement.id === character.referenceMeasurementId;

                return {
                    measurementId: measurement.id,
                    points: isReference && measurement.referenceSizingMethod === "pixel_measurement"
                        ? []
                        : measurement.points,
                    isReference,
                    isToShoulder: measurement.id === character.shoulderMeasurementId,
                };
            });
        const referenceMeasurementLine = measurementLines.find(line => line.isReference);
        const nameplateShoulderY = character.validShoulderY;
        const opacity = mutedByEditMode ? EDIT_MUTED_OPACITY : 1;
        const nameplateReferenceHeightPx = nameplateShoulderY === null
            ? height
            : height * (nameplateShoulderY - character.anchor.y);
        const labelOpacity = Math.exp(
            -((Math.log(nameplateReferenceHeightPx / LABEL_TARGET_SCALE_PX)) ** 2),
        );

        return {
            character,
            image: character.image,
            flippedHorizontally: character.image?.flippedHorizontally ?? false,
            name: character.name,
            owners: character.ownerIdentities,
            quadMeters,
            rectPx: {x, y, width, height},
            imageToScreenMat,
            measurementLines,
            baselinePoints: referenceMeasurementLine?.points ?? [],
            aspect: character.aspect,
            shoulderY: editing ? nameplateShoulderY : null,
            nameplateReferenceHeightPx,
            opacity,
            baselineOpacity: BASELINE_OPACITY * opacity,
            labelOpacity,
            mutedByEditMode,
            editing,
        };
    });

    return {
        widthPx,
        heightPx,
        viewProjMat,
        screenToClipMat,
        gridlineStepMeters,
        gridlinesOnTop,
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
