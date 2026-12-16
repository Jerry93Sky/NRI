//! CPU skinning for the two project R93 rigs. Walking uses the source clip's timing.
use crate::assets::{Atlas, Mesh, Vertex};
use glam::*;
use std::path::Path;
struct Bone {
    parent: Option<usize>,
    scale: Vec3,
    offset: Vec3,
    rest: Quat,
    turns: Vec<Quat>,
    moves: Vec<Vec3>,
}
struct Skin {
    base: Vertex,
    joints: [u16; 4],
    weights: [f32; 4],
}
pub struct Actor {
    bones: Vec<Bone>,
    inverse: Vec<(usize, Mat4)>,
    verts: Vec<Skin>,
    indices: Vec<usize>,
    times: Vec<f32>,
    idle: bool,
}
impl Actor {
    pub fn read(atlas: &mut Atlas, path: &Path) -> Self {
        let gl = gltf::Gltf::open(path).unwrap();
        let data = gl.blob.as_deref().unwrap();
        let mut bones: Vec<_> = gl
            .nodes()
            .map(|n| {
                let (t, r, s) = n.transform().decomposed();
                Bone {
                    parent: None,
                    scale: s.into(),
                    offset: t.into(),
                    rest: Quat::from_array(r),
                    turns: vec![],
                    moves: vec![],
                }
            })
            .collect();
        for node in gl.nodes() {
            for child in node.children() {
                assert!(child.index() > node.index());
                bones[child.index()].parent = Some(node.index());
            }
        }
        let mut times = vec![];
        for chan in gl.animations().next().unwrap().channels() {
            let bone = &mut bones[chan.target().node().index()];
            let r = chan.reader(|_| Some(data));
            let frames: Vec<_> = r.read_inputs().unwrap().collect();
            if times.is_empty() {
                times = frames
            } else {
                assert_eq!(frames, times);
            }
            use gltf::animation::util::ReadOutputs::*;
            match r.read_outputs().unwrap() {
                Rotations(q) => bone.turns = q.into_f32().map(Quat::from_array).collect(),
                Translations(t) => bone.moves = t.map(Vec3::from).collect(),
                _ => {}
            }
        }
        let skin = gl.skins().next().unwrap();
        let mut inverse: Vec<_> = skin
            .joints()
            .zip(
                skin.reader(|_| Some(data))
                    .read_inverse_bind_matrices()
                    .unwrap(),
            )
            .map(|(n, m)| (n.index(), Mat4::from_cols_array_2d(&m)))
            .collect();
        let mut verts = vec![];
        let mut indices = vec![];
        for node in gl.nodes() {
            let Some(mesh) = node.mesh() else { continue };
            for p in mesh.primitives() {
                let reader = p.reader(|_| Some(data));
                let start = verts.len();
                let m = p.material().pbr_metallic_roughness();
                let mut mat = if p.material().index() == Some(1) {
                    -10.
                } else {
                    0.
                };
                if let Some(t) = m.base_color_texture() {
                    if let gltf::image::Source::View { view, .. } = t.texture().source().source() {
                        mat = atlas.texture(&data[view.offset()..view.offset() + view.length()]);
                    }
                }
                // The two R93 rigs share a costume atlas layout. Preserve each palette on upload.
                if mat > 0. {
                    let style = if path.ends_with("woman.glb") { 1. } else { 2. };
                    atlas
                        .params
                        .insert(mat as i32, vec4(0., m.roughness_factor(), 0., style));
                }
                let bind = inverse.len() as u16;
                inverse.push((node.index(), Mat4::IDENTITY));
                let mut points: Vec<_> = reader
                    .read_positions()
                    .unwrap()
                    .map(|pos| Skin {
                        base: Vertex {
                            pos: pos.into(),
                            normal: Vec3::Y,
                            uv: Vec2::ZERO,
                            mat,
                            tint: Vec4::from_array(m.base_color_factor()).truncate(),
                        },
                        joints: [bind; 4],
                        weights: [1., 0., 0., 0.],
                    })
                    .collect();
                for (v, n) in points.iter_mut().zip(reader.read_normals().unwrap()) {
                    v.base.normal = n.into()
                }
                if let Some(uv) = reader.read_tex_coords(0) {
                    for (v, t) in points.iter_mut().zip(uv.into_f32()) {
                        v.base.uv = t.into()
                    }
                }
                if let Some(j) = reader.read_joints(0) {
                    for (v, j) in points.iter_mut().zip(j.into_u16()) {
                        v.joints = j
                    }
                }
                if let Some(w) = reader.read_weights(0) {
                    for (v, w) in points.iter_mut().zip(w.into_f32()) {
                        v.weights = w
                    }
                }
                indices.extend(
                    reader
                        .read_indices()
                        .unwrap()
                        .into_u32()
                        .map(|i| i as usize + start),
                );
                verts.extend(points);
            }
        }
        Self {
            bones,
            inverse,
            verts,
            indices,
            times,
            idle: false,
        }
    }
    pub fn pose(&mut self, walk: bool, time: f32) -> Option<Mesh> {
        if !walk && self.idle {
            return None;
        }
        self.idle = !walk;
        let t = (time * 1.41) % self.times.last().unwrap();
        let j = self
            .times
            .partition_point(|x| *x <= t)
            .clamp(1, self.times.len() - 1);
        let k = j - 1;
        let f = (t - self.times[k]) / (self.times[j] - self.times[k]);
        let mut globals: Vec<Mat4> = Vec::new();
        for b in &self.bones {
            let tr = if b.moves.is_empty() || !walk {
                b.offset
            } else {
                let p = b.moves[k].lerp(b.moves[j], f);
                vec3(b.offset.x, p.y, b.offset.z)
            };
            let rot = if b.turns.is_empty() {
                b.rest
            } else if walk {
                b.turns[k].slerp(b.turns[j], f)
            } else {
                b.turns[0].slerp(b.turns[b.turns.len() / 2], 0.5)
            };
            let parent = b.parent.map(|i| globals[i]).unwrap_or(Mat4::IDENTITY);
            globals.push(parent * Mat4::from_scale_rotation_translation(b.scale, rot, tr));
        }
        let palette: Vec<_> = self.inverse.iter().map(|(i, m)| globals[*i] * *m).collect();
        let mut min_y = f32::MAX;
        let mut vs: Vec<_> = self
            .verts
            .iter()
            .map(|s| {
                let mut v = s.base;
                let mut p = Vec3::ZERO;
                let mut n = p;
                for i in 0..4 {
                    let w = s.weights[i];
                    if w == 0. {
                        continue;
                    }
                    let b = palette[s.joints[i] as usize];
                    p += w * b.transform_point3(v.pos);
                    n += w * b.transform_vector3(v.normal);
                }
                v.pos = p * 0.615;
                min_y = min_y.min(v.pos.y);
                v.normal = n.normalize_or_zero();
                v
            })
            .collect();
        for v in &mut vs {
            v.pos.y -= min_y;
        }
        Some(Mesh(self.indices.iter().map(|i| vs[*i]).collect()))
    }
}
