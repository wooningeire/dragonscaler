@group(0) @binding(0) var<uniform> uniforms: Uniforms;

struct Uniforms {
    view_proj_mat: mat4x4f,
}

struct VertOut {
    @builtin(position) pos_builtin: vec4f,
    @location(0) pos: vec2f,
    @location(1) uv: vec2f,
}

// @group(0) @binding(0) var<uniform> params: QuadParams;
// @group(1) @binding(0) var textureSampler: sampler;
// @group(1) @binding(1) var textureSource: texture_2d<f32>;
// @group(3) @binding(0) var diffuse_texture: texture_2d<f32>;

@vertex
fn vert(
    @location(0) pos: vec2f,
) -> VertOut {
    var out: VertOut;

    let frustum_pos = uniforms.view_proj_mat * vec4f(pos, 0, 1);

    out.pos_builtin = frustum_pos;
    out.pos = pos;
    out.uv = frustum_pos.xy / frustum_pos.w;

    return out;
}

@fragment
fn frag(
    in: VertOut,
) -> @location(0) vec4f {
    return vec4f(in.uv, 0.5, 1);
}