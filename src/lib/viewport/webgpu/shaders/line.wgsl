struct Camera {
    viewProj: mat4x4f,
    screenToClip: mat4x4f,
}

struct VertOut {
    @builtin(position) position: vec4f,
    @location(0) color: vec4f,
}

@group(0) @binding(0) var<uniform> camera: Camera;

@vertex
fn vertex(
    @location(0) position: vec2f,
    @location(1) color: vec4f,
) -> VertOut {
    var out: VertOut;

    out.position = camera.screenToClip * vec4f(position, 0, 1);
    out.color = color;

    return out;
}

@fragment
fn fragment(input: VertOut) -> @location(0) vec4f {
    return input.color;
}

@fragment
fn multiplyFragment(input: VertOut) -> @location(0) vec4f {
    return vec4f(
        input.color.rgb * input.color.a,
        input.color.a,
    );
}
