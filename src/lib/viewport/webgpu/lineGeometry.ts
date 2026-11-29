import { vec2d } from "wgpu-matrix";
import type {
    CharacterMeasurementRenderItem,
    CharacterRenderFrame,
    CharacterRenderItem,
    RectPx,
} from "../characterRenderModel";
import type { Point } from "../../character/measurement/Point";
import { sampleBaselinePath } from "../../character/measurement/baselineGeometry";
import {
    BASELINE_BLACK_COLOR,
    BASELINE_WHITE_COLOR,
    CENTER_FILL_COLOR,
    CENTER_OUTLINE_COLOR,
    GRIDLINE_LIGHT_COLOR,
    GRIDLINE_STRONG_COLOR,
    MEASUREMENT_RED_COLOR,
    MEASUREMENT_RED_OUTLINE_COLOR,
    SHOULDER_MARK_COLOR,
    SHOULDER_MARK_OUTLINE_COLOR,
} from "./constants";
import type { ColorRgba } from "./types";
import { withOpacity } from "./utils";

export const buildGridLineVertices = (frame: CharacterRenderFrame) => {
    const vertices: number[] = [];

    for (const gridline of frame.gridlines) {
        const weightPx = gridline.weight === "origin" ? 4 : 2;
        const color = gridline.weight === "light"
            ? GRIDLINE_LIGHT_COLOR
            : GRIDLINE_STRONG_COLOR;

        if (gridline.orientation === "x") {
            appendRect(
                vertices,
                {
                    x: gridline.offsetPx - weightPx * 0.5,
                    y: 0,
                    width: weightPx,
                    height: frame.heightPx,
                },
                color,
            );
        } else {
            appendRect(
                vertices,
                {
                    x: 0,
                    y: gridline.offsetPx - weightPx * 0.5,
                    width: frame.widthPx,
                    height: weightPx,
                },
                color,
            );
        }
    }

    return new Float32Array(vertices);
};

export const buildCharacterLineVertices = (frame: CharacterRenderFrame) => {
    const vertices: number[] = [];

    for (const item of frame.items) {
        for (const measurement of item.measurementLines) {
            if (measurement.points.length < 2) continue;

            const outlineColor = measurement.isReference
                ? BASELINE_WHITE_COLOR
                : MEASUREMENT_RED_OUTLINE_COLOR;
            const fillColor = measurement.isReference
                ? BASELINE_BLACK_COLOR
                : MEASUREMENT_RED_COLOR;

            appendMeasurementStroke(
                vertices,
                item,
                measurement,
                item.rectPx.height * 0.01,
                withOpacity(outlineColor, item.baselineOpacity),
            );
            appendMeasurementStroke(
                vertices,
                item,
                measurement,
                item.rectPx.height * 0.003,
                withOpacity(fillColor, item.baselineOpacity),
            );
        }

        if (item.shoulderY !== null) {
            appendShoulderGuide(
                vertices,
                item,
                item.shoulderY,
            );
        }

        if (item.editing) {
            appendAnchorControl(vertices, item);
        }
    }

    return new Float32Array(vertices);
};

const appendMeasurementStroke = (
    vertices: number[],
    item: CharacterRenderItem,
    measurement: CharacterMeasurementRenderItem,
    thicknessPx: number,
    color: ColorRgba,
) => {
    const points = sampleBaselinePath(measurement.points);

    for (let index = 1; index < points.length; index++) {
        const start = imagePointToScreenPx(item, points[index - 1].x, points[index - 1].y);
        const end = imagePointToScreenPx(item, points[index].x, points[index].y);
        appendLineSegment(
            vertices,
            start,
            end,
            thicknessPx,
            color,
        );
    }
};

const appendShoulderGuide = (
    vertices: number[],
    item: CharacterRenderItem,
    shoulderY: number,
) => {
    const start = imagePointToScreenPx(item, 0, shoulderY);
    const end = imagePointToScreenPx(item, item.aspect, shoulderY);

    appendLineSegment(
        vertices,
        start,
        end,
        item.rectPx.height * 0.01,
        withOpacity(
            SHOULDER_MARK_OUTLINE_COLOR,
            item.baselineOpacity,
        ),
    );
    appendLineSegment(
        vertices,
        start,
        end,
        item.rectPx.height * 0.003,
        withOpacity(
            SHOULDER_MARK_COLOR,
            item.baselineOpacity,
        ),
    );
};

const appendAnchorControl = (
    vertices: number[],
    item: CharacterRenderItem,
) => {
    const anchor = imagePointToScreenPx(
        item,
        item.character.anchor.x * item.aspect,
        item.character.anchor.y,
    );

    appendRect(
        vertices,
        {
            x: anchor.x - 6,
            y: anchor.y - 6,
            width: 12,
            height: 12,
        },
        CENTER_OUTLINE_COLOR,
    );
    appendRect(
        vertices,
        {
            x: anchor.x - 4,
            y: anchor.y - 4,
            width: 8,
            height: 8,
        },
        CENTER_FILL_COLOR,
    );
};

const imagePointToScreenPx = (item: CharacterRenderItem, imageX: number, imageY: number): Point => {
    const [x, y] = vec2d.transformMat4([imageX, imageY], item.imageToScreenMat);
    return {x, y};
};

const appendLineSegment = (
    vertices: number[],
    start: Point,
    end: Point,
    thicknessPx: number,
    color: ColorRgba,
) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) return;

    const normalX = -dy / length * thicknessPx * 0.5;
    const normalY = dx / length * thicknessPx * 0.5;
    const p0 = {x: start.x + normalX, y: start.y + normalY};
    const p1 = {x: start.x - normalX, y: start.y - normalY};
    const p2 = {x: end.x + normalX, y: end.y + normalY};
    const p3 = {x: end.x - normalX, y: end.y - normalY};

    appendTriangleQuad(
        vertices,
        p0,
        p1,
        p2,
        p3,
        color,
    );
};

const appendRect = (
    vertices: number[],
    rect: RectPx,
    color: ColorRgba,
) => {
    const p0 = {x: rect.x, y: rect.y};
    const p1 = {x: rect.x, y: rect.y + rect.height};
    const p2 = {x: rect.x + rect.width, y: rect.y};
    const p3 = {x: rect.x + rect.width, y: rect.y + rect.height};

    appendTriangleQuad(
        vertices,
        p0,
        p1,
        p2,
        p3,
        color,
    );
};

const appendTriangleQuad = (
    vertices: number[],
    p0: Point,
    p1: Point,
    p2: Point,
    p3: Point,
    color: ColorRgba,
) => {
    appendLineVertex(vertices, p0, color);
    appendLineVertex(vertices, p1, color);
    appendLineVertex(vertices, p2, color);
    appendLineVertex(vertices, p2, color);
    appendLineVertex(vertices, p1, color);
    appendLineVertex(vertices, p3, color);
};

const appendLineVertex = (
    vertices: number[],
    point: Point,
    color: ColorRgba,
) => {
    vertices.push(
        point.x,
        point.y,
        color[0],
        color[1],
        color[2],
        color[3],
    );
};
