import { Tween } from "svelte/motion";
import { mat4d, vec3d, type Vec3Arg } from "wgpu-matrix";
import type { Point } from "../character/measurement/Point";
import { mod, PI_2, REV } from "../math";
import type { Camera } from "./Camera.svelte";


const ORBIT_CONTROL_SCALE = 0.005;

type OrbitMoveOptions = {
    duration: number,
    easing: (t: number) => number,
};

export class CameraOrbit {
    private readonly viewportHeight: () => number;
    private readonly zoomTween = new Tween(Math.log2(72), {duration: 0});
    private readonly targetTween = new Tween({x: 0, y: 2, z: 0}, {duration: 0});

    lat = $state(PI_2);
    long = $state(0);
    readonly zoom = $derived(2 ** this.zoomTween.current);
    readonly radius = $derived.by(() => Math.max(1, this.viewportHeight()) * 0.5 / this.zoom);

    readonly offset = $derived.by(() => {
        const {x, y, z} = this.targetTween.current;
        return vec3d.fromValues(x, y, z);
    });

    readonly orientation = $derived(mat4d.mul(
        mat4d.rotationZ(-this.long),
        mat4d.rotationX(PI_2 - this.lat),
    ));
    readonly pos = $derived(vec3d.add(
        vec3d.transformMat4([0, 0, this.radius], this.orientation),
        this.offset,
    ));
    readonly viewInvMat = $derived(mat4d.mul(mat4d.translation(this.pos), this.orientation));

    constructor(viewportHeight: () => number) {
        this.viewportHeight = viewportHeight;
    }

    moveTo(target: Vec3Arg, zoom?: number, options?: OrbitMoveOptions) {
        if (zoom !== undefined) {
            if (!Number.isFinite(zoom) || zoom <= 0) return;
            this.zoomTween.set(Math.log2(zoom), options);
        }

        this.targetTween.set({
            x: target[0],
            y: target[1],
            z: target[2],
        }, options);
    }

    pan(movement: Point, camera: Camera) {
        const delta = camera.screenOffsetToWorld(movement.x, movement.y);
        this.moveTo(vec3d.sub(this.offset, delta));
    }

    turn(movement: Point) {
        this.lat = mod(this.lat + movement.y * ORBIT_CONTROL_SCALE, REV);

        const direction = PI_2 < this.lat && this.lat < 3 * PI_2 ? -1 : 1;
        this.long = mod(this.long + direction * movement.x * ORBIT_CONTROL_SCALE, REV);
    }
}
