import { Tween } from "svelte/motion";
import { mat4d, vec3d, type Vec3Arg } from "wgpu-matrix";
import type { Point } from "../character/measurement/Point";
import { mod, PI_2, REV } from "../math";


const ORBIT_CONTROL_SCALE = 0.005;

export class CameraOrbit {
    private readonly radiusTween = new Tween(Math.log2(3), {duration: 0});
    private readonly targetTween = new Tween({x: 0, y: 2, z: 0}, {duration: 0});

    lat = $state(PI_2);
    long = $state(0);
    readonly radius = $derived(2 ** this.radiusTween.current);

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

    moveTo(
        target: Vec3Arg,
        radius?: number,
        options?: {
            duration: number,
            easing: (t: number) => number,
        },
    ) {
        if (radius !== undefined) {
            if (!Number.isFinite(radius) || radius <= 0) return;
            this.radiusTween.set(Math.log2(radius), options);
        }

        this.targetTween.set({
            x: target[0],
            y: target[1],
            z: target[2],
        }, options);
    }

    pan(deltaMeters: Vec3Arg) {
        this.moveTo(vec3d.sub(this.offset, deltaMeters));
    }

    turn(movement: Point) {
        this.lat = mod(this.lat + movement.y * ORBIT_CONTROL_SCALE, REV);

        const direction = PI_2 < this.lat && this.lat < 3 * PI_2 ? -1 : 1;
        this.long = mod(this.long + direction * movement.x * ORBIT_CONTROL_SCALE, REV);
    }
}
