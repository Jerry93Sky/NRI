use bytemuck::{Pod, Zeroable};
use glam::*;
use std::{
    collections::HashMap,
    io::{Read, Write},
    path::Path,
};
pub const TEX: u32 = 1024;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct Vertex {
    pub pos: Vec3,
    pub normal: Vec3,
    pub uv: Vec2,
    pub tint: Vec3,
    pub mat: f32,
}
#[derive(Default)]
pub struct Mesh(pub Vec<Vertex>);
#[derive(Default)]
pub struct Atlas {
    pub params: HashMap<i32, Vec4>,
    pub maps: Vec<image::RgbaImage>,
    ids: HashMap<u64, f32>,
}
impl Atlas {
    // Fixed array layers 0..6 for the landscape and cloth samples in ford.wgsl.
    pub fn environment(&mut self, dir: &Path) {
        assert!(self.maps.is_empty());
        let sheet = image::open(dir.join("ford-stone-oak.png")).unwrap();
        let half = sheet.height() / 2;
        for row in 0..2 {
            self.maps.push(
                sheet
                    .crop_imm(0, row * half, sheet.width(), half)
                    .resize_exact(TEX, TEX, image::imageops::FilterType::Lanczos3)
                    .into_rgba8(),
            );
        }
        for file in [
            "grass_ground-Diffuse.jpg",
            "rough_linen-Diffuse.jpg",
            "rough_linen-nor_gl.jpg",
            "bark_brown_02-Diffuse.jpg",
        ] {
            self.texture(&std::fs::read(dir.join(file)).unwrap());
        }
        let mut sprays = image::open(dir.join("riparian.png"))
            .unwrap()
            .resize_exact(TEX, TEX, image::imageops::FilterType::Triangle)
            .into_rgba8();
        for p in sprays.pixels_mut() {
            let floor = p[0].min(p[1]).min(p[2]);
            p[3] = ((230. - floor as f32) * 5.).clamp(0., 255.) as u8;
            if p[3] < 100 {
                *p = image::Rgba([72, 76, 37, 0]);
            }
        }
        self.maps.push(sprays);
        for file in [
            "grass-Diffuse.jpg",
            "grass_ground-nor_gl.jpg",
            "fine_grained_wood-Diffuse.jpg",
            "../inn/slate.png",
            "../inn/mossy-masonry.png",
            "../inn/flagstone.png",
        ] {
            self.texture(&std::fs::read(dir.join(file)).unwrap());
        }
        assert_eq!(self.maps.len(), 13);
    }
    pub fn texture(&mut self, data: &[u8]) -> f32 {
        use std::hash::{Hash, Hasher};
        let mut h = std::collections::hash_map::DefaultHasher::new();
        data.hash(&mut h);
        let key = h.finish();
        if let Some(id) = self.ids.get(&key) {
            return *id;
        }
        let im = image::load_from_memory(data).expect("Invalid project texture");
        self.maps.push(
            im.resize_exact(TEX, TEX, image::imageops::FilterType::Triangle)
                .into_rgba8(),
        );
        let id = self.maps.len() as f32;
        self.ids.insert(key, id);
        id
    }
    pub fn inn(&mut self, dir: &Path) -> Mesh {
        let mut bytes = Vec::new();
        flate2::read::GzDecoder::new(std::fs::File::open(dir.join("dusk.bin")).unwrap())
            .read_to_end(&mut bytes)
            .unwrap();
        let mut mesh = Mesh::default();
        let mut b = bytes.as_slice();
        while !b.is_empty() {
            let (part, surface) = std::str::from_utf8(&b[..24])
                .unwrap()
                .trim_end_matches('\0')
                .split_once(':')
                .unwrap();
            let n = u32::from_le_bytes(b[24..28].try_into().unwrap()) as usize;
            let batch = &b[28..28 + n * 13];
            b = &b[28 + n * 13..];
            if !matches!(part, "base" | "shell" | "leaf" | "roof" | "front") {
                continue;
            }
            let mat = match surface {
                "glass" => -1.,
                "plain" => 0.,
                name => {
                    let k = if name == "weathered" {
                        "lime-plaster"
                    } else {
                        name
                    };
                    -10. - self.texture(&std::fs::read(dir.join(format!("{k}.png"))).unwrap())
                }
            };
            for data in batch.chunks_exact(39) {
                let mut tri = [Vertex::zeroed(); 3];
                for (v, c) in tri.iter_mut().zip(data.chunks_exact(13)) {
                    let a = |i: usize| i16::from_le_bytes([c[i], c[i + 1]]) as f32;
                    v.pos = vec3(a(0), a(2), a(4)) / 3000.;
                    v.uv = vec2(a(6), -a(8)) / 512.;
                    v.tint = (vec3(c[10] as f32, c[11] as f32, c[12] as f32) / 255.).powf(2.2);
                    // Distinguish the inn's roof tiles from walls sharing their source image.
                    v.mat = if part == "roof" && mat < -17. {
                        mat - 200.
                    } else {
                        mat
                    };
                }
                let normal = (tri[1].pos - tri[0].pos)
                    .cross(tri[2].pos - tri[0].pos)
                    .normalize_or_zero();
                for mut v in tri {
                    v.normal = normal;
                    mesh.0.push(v)
                }
            }
        }
        mesh
    }
    pub fn model(&mut self, file: &Path, filter: Option<&str>) -> Mesh {
        let gl = gltf::Gltf::open(file).expect("Missing GLB");
        let bin = gl.blob.as_ref().unwrap();
        let mut textures = HashMap::new();
        let mut mesh = Mesh::default();
        let mut stack: Vec<_> = gl
            .scenes()
            .next()
            .unwrap()
            .nodes()
            .map(|n| (n, Mat4::IDENTITY))
            .collect();
        while let Some((node, world)) = stack.pop() {
            let world = world * Mat4::from_cols_array_2d(&node.transform().matrix());
            stack.extend(node.children().map(|n| (n, world)));
            if let Some(name) = filter {
                if node.name() != Some(name) {
                    continue;
                }
            }
            let Some(m) = node.mesh() else { continue };
            let norm = Mat3::from_mat4(world).inverse().transpose();
            for p in m.primitives() {
                let r = p.reader(|_| Some(bin));
                let material = p.material();
                let pbr = material.pbr_metallic_roughness();
                let tint = Vec4::from_array(pbr.base_color_factor()).truncate();
                let mut mat = 0.;
                if let Some(tex) = pbr.base_color_texture() {
                    let src = tex.texture().source();
                    mat = *textures
                        .entry(src.index())
                        .or_insert_with(|| match src.source() {
                            gltf::image::Source::View { view, .. } => {
                                self.texture(&bin[view.offset()..view.offset() + view.length()])
                            }
                            gltf::image::Source::Uri { uri, .. } => {
                                assert!(
                                    uri.chars().all(|c| c.is_ascii_alphanumeric() || c == '.')
                                        && uri.ends_with(".png")
                                );
                                self.texture(&std::fs::read(file.with_file_name(uri)).unwrap())
                            }
                        });
                }
                let base = mat;
                if let Some(tex) = material.normal_texture() {
                    let src = tex.texture().source();
                    mat = *textures
                        .entry(src.index())
                        .or_insert_with(|| match src.source() {
                            gltf::image::Source::View { view, .. } => {
                                self.texture(&bin[view.offset()..view.offset() + view.length()])
                            }
                            gltf::image::Source::Uri { uri, .. } => {
                                assert!(
                                    uri.chars().all(|c| c.is_ascii_alphanumeric() || c == '.')
                                        && uri.ends_with(".png")
                                );
                                self.texture(&std::fs::read(file.with_file_name(uri)).unwrap())
                            }
                        });
                } else {
                    mat = 0.;
                }
                if base > 0. {
                    self.params.insert(
                        base as i32,
                        vec4(mat, pbr.roughness_factor(), pbr.metallic_factor(), 0.),
                    );
                }
                mat = base;
                if material.emissive_factor().iter().any(|e| *e > 0.02)
                    || material.name().unwrap_or("").contains("Amber glass")
                {
                    mat = -1.;
                }
                let mut vertices: Vec<_> = r
                    .read_positions()
                    .unwrap()
                    .map(|pos| Vertex {
                        pos: world.transform_point3(pos.into()),
                        normal: Vec3::Y,
                        uv: Vec2::ZERO,
                        tint,
                        mat,
                    })
                    .collect();
                if let Some(ns) = r.read_normals() {
                    for (v, n) in vertices.iter_mut().zip(ns) {
                        v.normal = (norm * Vec3::from(n)).normalize_or_zero();
                    }
                }
                if let Some(uv) = r.read_tex_coords(0) {
                    for (v, t) in vertices.iter_mut().zip(uv.into_f32()) {
                        v.uv = t.into()
                    }
                }
                if let Some(ix) = r.read_indices() {
                    mesh.0.extend(ix.into_u32().map(|i| vertices[i as usize]))
                } else {
                    mesh.0.extend(vertices)
                }
            }
        }
        assert!(!mesh.0.is_empty(), "Missing mesh: {filter:?}");
        let lo = mesh
            .0
            .iter()
            .fold(Vec3::splat(f32::INFINITY), |a, v| a.min(v.pos));
        let hi = mesh
            .0
            .iter()
            .fold(Vec3::splat(f32::NEG_INFINITY), |a, v| a.max(v.pos));
        let _ = writeln!(std::io::stdout(), "{} {:?}", file.display(), hi - lo);
        for v in &mut mesh.0 {
            v.pos -= vec3((lo.x + hi.x) / 2., lo.y, (lo.z + hi.z) / 2.)
        }
        mesh
    }
}
