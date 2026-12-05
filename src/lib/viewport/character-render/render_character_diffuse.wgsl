@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(1) @binding(0) var texture_sampler: sampler;
@group(1) @binding(1) var texture_source: texture_2d<f32>;

struct Uniforms {
    view_proj_mat: mat4x4f,
    model_mat: mat4x4f,
}

struct VertOut {
    @builtin(position) pos_builtin: vec4f,
    @location(0) pos: vec2f,
    @location(1) screen_uv: vec2f,
    @location(2) texture_uv: vec2f,
}

@vertex
fn vert(
    @location(0) pos: vec2f,
    @location(1) texture_uv: vec2f,
) -> VertOut {
    var out: VertOut;

    let world_pos = uniforms.model_mat * vec4f(pos, 0, 1);
    let frustum_pos = uniforms.view_proj_mat * world_pos;

    out.pos_builtin = frustum_pos;
    out.pos = world_pos.xy;
    out.screen_uv = frustum_pos.xy / frustum_pos.w;
    out.texture_uv = texture_uv;

    return out;
}

@fragment
fn frag(
    in: VertOut,
) -> @location(0) vec4f {
    let texture_color = textureSample(texture_source, texture_sampler, in.texture_uv);
    return vec4f(texture_color.rgb * texture_color.a, texture_color.a);
}
