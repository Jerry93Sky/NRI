//! Static diffuse transfer for the original village. A probe stores incident
//! albedo in RGB and the fraction of unoccluded sky in alpha. The two halves
//! of the last atlas slice contain the timber and stone bridge variants.
use crate::{
    assets::{Mesh, TEX},
    world::World,
};
use glam::*;
const N: i32 = 128;
const H: i32 = 32;
fn index(v: IVec3) -> Option<usize> {
    if v.min_element() < 0 || v.x >= N || v.z >= N || v.y >= H {
        return None;
    }
    Some((v.x + N * (v.z + v.y * N)) as usize)
}
fn cell(p: Vec3) -> Vec3 {
    p * 4. + vec3(64., 6., 64.)
}
fn sample(grid: &mut [Vec3], mesh: &Mesh, origin: Vec3, scale: f32, angle: f32) {
    let rot = Quat::from_rotation_y(angle);
    for tri in mesh.0.chunks_exact(3) {
        let v = tri[0];
        if matches!(v.mat as i32, -2 | -4 | -9 | -16 | -17 | -18 | -19 | -5) {
            continue;
        }
        let point = |i: usize| cell(origin + rot * (tri[i].pos * scale));
        let a = point(0);
        let b = point(1);
        let c = point(2);
        let steps = (a.distance(b).max(a.distance(c)).ceil() as i32).clamp(1, 16);
        let tint = match v.mat as i32 {
            -3 => vec3(0.118, 0.135, 0.062),
            -1 => vec3(0.95, 0.48, 0.133),
            _ => v.tint.clamp(Vec3::splat(0.018), Vec3::splat(0.55)),
        };
        for i in 0..=steps {
            for j in 0..=steps - i {
                let p = a + ((b - a) * i as f32 + (c - a) * j as f32) / steps as f32;
                if let Some(k) = index(p.floor().as_ivec3()) {
                    grid[k] = tint;
                }
            }
        }
    }
}
pub fn bake(meshes: &[Mesh], world: &World) -> image::RgbaImage {
    let mut grid = vec![Vec3::ZERO; (N * N * H) as usize];
    for o in world.instances() {
        if matches!(o.id, 12 | 13 | 14 | 19 | 21) || o.p.xz().abs().max_element() > 19. {
            continue;
        }
        sample(&mut grid, &meshes[o.id], o.p, o.scale, o.angle);
    }
    let rays: Vec<Vec<IVec3>> = (0..24)
        .map(|k| {
            let a = k as f32 * 2.399963;
            let h = (k as f32 + 0.5) / 12. - 1.;
            let r = (1. - h * h).sqrt();
            let v = vec3(r * a.cos(), h, r * a.sin());
            (1..=12)
                .map(|j| (v * j as f32).round().as_ivec3())
                .collect()
        })
        .collect();
    let mut image = image::RgbaImage::new(TEX, TEX);
    for (variant, bridge) in [14, 19].into_iter().enumerate() {
        let mut volume = grid.clone();
        sample(&mut volume, &meshes[bridge], Vec3::ZERO, 1., 0.);
        for y in 0..H {
            for z in 0..N {
                for x in 0..N {
                    let p = ivec3(x, y, z);
                    let u = (x + y % 8 * N) as u32;
                    let v = (z + y / 8 * N) as u32;
                    if variant == 1 && !(29..=124).contains(&x)
                        || variant == 1 && !(54..=94).contains(&z)
                    {
                        let value = *image.get_pixel(u, v);
                        image.put_pixel(u, v + 512, value);
                        continue;
                    }
                    let mut tint = Vec3::ZERO;
                    let mut sky = 1f32;
                    for (i, ray) in rays.iter().enumerate() {
                        for (step, offset) in ray.iter().enumerate() {
                            let Some(k) = index(p + *offset) else { break };
                            if volume[k] != Vec3::ZERO {
                                let w = 1. - step as f32 / 13.;
                                if i >= 12 {
                                    sky -= w / 12.;
                                }
                                tint += volume[k] * (w / 12.);
                                break;
                            }
                        }
                    }
                    let c = tint.clamp(Vec3::ZERO, Vec3::ONE).powf(1. / 2.2) * 255.;
                    image.put_pixel(
                        u,
                        v + variant as u32 * 512,
                        image::Rgba([c.x as u8, c.y as u8, c.z as u8, (sky * 255.) as u8]),
                    );
                }
            }
        }
    }
    image
}
#[test]
fn bounds() {
    assert_eq!(index(ivec3(127, 31, 127)), Some(524287));
    assert_eq!(index(ivec3(-1, 0, 0)), None);
    assert_eq!(cell(Vec3::ZERO), vec3(64., 6., 64.));
}
