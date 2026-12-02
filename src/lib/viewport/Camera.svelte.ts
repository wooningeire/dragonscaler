import { mat4d, vec2d, vec3d, type Mat4d } from "wgpu-matrix";

type CameraControlScheme = {
    readonly radius: number,
    readonly viewInvMat: Mat4d,
};

type ViewportDimsPx = {
    width: number,
    height: number,
};

const REFERENCE_HEIGHT_PX = 432;

export class Camera {
    private readonly controlScheme: CameraControlScheme;
    readonly viewportDimsPx: ViewportDimsPx;

    fovy = $state(Math.PI / 2);

    private readonly width = $derived.by(() => Math.max(1, this.viewportDimsPx.width));
    private readonly height = $derived.by(() => Math.max(1, this.viewportDimsPx.height));
    readonly aspect = $derived(this.width / this.height);
    private readonly tanHalfFovy = $derived(Math.tan(this.fovy * 0.5));
    readonly scalePxPerMeter = $derived.by(() => (
        REFERENCE_HEIGHT_PX / (2 * this.controlScheme.radius * this.tanHalfFovy)
    ));

    readonly proj = $derived.by(() => {
        // Evaluate fovy at the reference height to keep pixel scale stable on resize.
        const distance = this.controlScheme.radius;
        const halfHeight = this.height / (2 * this.scalePxPerMeter);
        const halfWidth = halfHeight * this.aspect;

        return mat4d.ortho(
            -halfWidth,
            halfWidth,
            -halfHeight,
            halfHeight,
            distance * 0.01,
            distance * 100,
        );
    });
    readonly viewInvMat = $derived.by(() => this.controlScheme.viewInvMat);
    readonly viewMat = $derived(mat4d.inverse(this.viewInvMat));
    readonly viewProjMat = $derived(mat4d.mul(this.proj, this.viewMat));
    readonly viewProjInvMat = $derived(mat4d.mul(this.viewInvMat, mat4d.inverse(this.proj)));

    readonly screenToClipMat = $derived(mat4d.ortho(0, this.width, this.height, 0, 0, 1));
    readonly clipToScreenMat = $derived(mat4d.inverse(this.screenToClipMat));
    readonly worldToScreenMat = $derived(mat4d.mul(this.clipToScreenMat, this.viewProjMat));
    readonly screenToWorldMat = $derived(mat4d.mul(this.viewProjInvMat, this.screenToClipMat));

    constructor(controlScheme: CameraControlScheme, viewportDimsPx: ViewportDimsPx) {
        this.controlScheme = controlScheme;
        this.viewportDimsPx = viewportDimsPx;
    }

    worldToScreen(x: number, y: number) {
        return vec2d.transformMat4([x, y], this.worldToScreenMat);
    }

    screenToWorld(x: number, y: number) {
        return vec2d.transformMat4([x, y], this.screenToWorldMat);
    }

    screenOffsetToWorld(x: number, y: number, scalePxPerMeter=this.scalePxPerMeter) {
        const ratio = this.scalePxPerMeter / scalePxPerMeter;
        return vec3d.transformMat4Upper3x3([x * ratio, y * ratio, 0], this.screenToWorldMat);
    }
}
