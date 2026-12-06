import { mat4, vec2, vec3, type Mat4 } from "wgpu-matrix";

type CameraControlScheme = {
    readonly radius: number,
    readonly viewInvMat: Mat4,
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


    readonly heightM = $derived(this.height / this.scalePxPerMeter);
    readonly proj = $derived.by(() => {
        const distance = this.controlScheme.radius;
        const halfHeightM = this.heightM / 2;
        const halfWidthM = halfHeightM * this.aspect;

        return mat4.ortho(
            -halfWidthM,
            halfWidthM,
            -halfHeightM,
            halfHeightM,
            distance * 0.01,
            distance * 100,
        );
    });
    readonly viewInvMat = $derived.by(() => this.controlScheme.viewInvMat);
    readonly viewMat = $derived(mat4.inverse(this.viewInvMat));
    readonly viewProjMat = $derived(mat4.mul(this.proj, this.viewMat));
    readonly viewProjInvMat = $derived(mat4.mul(this.viewInvMat, mat4.inverse(this.proj)));

    readonly screenToClipMat = $derived(mat4.ortho(0, this.width, this.height, 0, 0, 1));
    readonly clipToScreenMat = $derived(mat4.inverse(this.screenToClipMat));
    readonly worldToScreenMat = $derived(mat4.mul(this.clipToScreenMat, this.viewProjMat));
    readonly screenToWorldMat = $derived(mat4.mul(this.viewProjInvMat, this.screenToClipMat));

    constructor(controlScheme: CameraControlScheme, viewportDimsPx: ViewportDimsPx) {
        this.controlScheme = controlScheme;
        this.viewportDimsPx = viewportDimsPx;
    }

    worldToScreen(x: number, y: number) {
        return vec2.transformMat4([x, y], this.worldToScreenMat);
    }

    screenToWorld(x: number, y: number) {
        return vec2.transformMat4([x, y], this.screenToWorldMat);
    }

    screenOffsetToWorld(x: number, y: number, scalePxPerMeter=this.scalePxPerMeter) {
        const ratio = this.scalePxPerMeter / scalePxPerMeter;
        return vec3.transformMat4Upper3x3([x * ratio, y * ratio, 0], this.screenToWorldMat);
    }
}
