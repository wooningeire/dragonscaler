import type { CharacterRenderFrame, RectPx } from "../characterRenderModel";
import type { Point } from "../../character/measurement/Point";
import {
    CENTER_FILL_COLOR,
    GRIDLINE_LIGHT_COLOR,
    GRIDLINE_STRONG_COLOR,
} from "./constants";
import type { ColorRgba } from "./types";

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

export const buildAnchorVertices = (anchor: CharacterRenderFrame["editAnchorPx"]) => {
    const vertices: number[] = [];

    if (anchor !== null) {
        appendRect(
            vertices,
            {x: anchor[0] - 4, y: anchor[1] - 4, width: 8, height: 8},
            CENTER_FILL_COLOR,
        );
    }

    return new Float32Array(vertices);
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
