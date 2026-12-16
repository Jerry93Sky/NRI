//! Shared river cross-section. Positive depth is measured down from the waterline.
use super::*;
const LEVEL: f32 = -1.071;
fn smooth(t: f32) -> f32 {
    let x = t.clamp(0., 1.);
    x * x * (3. - 2. * x)
}
pub fn ground(x: f32, z: f32) -> f32 {
    let d = (x - 3. - bank(z)).abs();
    let verge = smooth(((z - 2.5).abs() - 1.69) / 1.47);
    let hummock = 0.125
        + 0.082 * (z * 1.72 + x).sin()
        + 0.048 * (x * 3.1 - z).sin()
        + 0.032 * (z * 4.5 + x * 4.).sin();
    let margin = smooth((d - 4.5) * 2.1) * smooth((6.82 - d) * 0.91);
    let outskirts = smooth((d - 4.5) / 2.) * smooth(((z.abs() - 10.).max(x.abs() - 17.)) / 5.);
    let clearance = if x < 0. && z < 1. {
        smooth((x + 4.4) * 1.3)
    } else {
        1.
    };
    verge
        * (margin * hummock * clearance
            + outskirts * (0.91 + 0.48 * (x * 0.83 + z * 0.5).sin() + 0.26 * (x * 1.27 - z).sin()))
}
fn bed(d: f32, z: f32, side: f32) -> f32 {
    let t = z + side * 7.4;
    let width = 1.08 + 0.31 * (t * 1.24).sin() + 0.18 * (t * 3.2).sin() + 0.23 * (t * 0.49).cos();
    let u = (4.5 - d) / width;
    let shelf = smooth(u) * 1.23 + 0.72 * smooth((u - 0.92) * 0.91);
    let grit = 0.063 * (d * 9. + z * 7.).sin() + 0.094 * (z * 4.3 - d * 3.).sin();
    -shelf + grit * smooth(u * 3.)
}
pub fn surface(x: f32, z: f32) -> f32 {
    let delta = x - 3. - bank(z);
    if delta.abs() >= 4.5 {
        ground(x, z)
    } else {
        bed(delta.abs(), z, delta.signum())
    }
}
pub fn water(m: &mut Mesh) {
    // Carry depth at each vertex so shoals and animated ripples meet the same bed.
    for j in -120..120 {
        let z = j as f32 * 0.25;
        for i in -24..24 {
            let u = i as f32 * 0.1875;
            let p = |d: f32, z: f32| vec3(3. + bank(z) + d, LEVEL, z);
            let start = m.0.len();
            m.quad(
                p(u, z),
                p(u, z + 0.25),
                p(u + 0.1875, z + 0.25),
                p(u + 0.1875, z),
                Vec3::ONE,
                -2.,
            );
            for v in &mut m.0[start..] {
                v.tint.x = LEVEL - surface(v.pos.x, v.pos.z);
            }
        }
    }
}
fn boulder(m: &mut Mesh, p: Vec3, r: f32, rng: &mut Rng) {
    // Faulted, inclined rings share corners to prevent holes at the waterline.
    let start = m.0.len();
    let scale = vec3(
        0.69 + rng.f() * 0.52,
        0.55 + 0.44 * rng.f(),
        0.65 + 0.78 * rng.f(),
    ) * r;
    let k = rng.diff() * 0.29;
    let a = rng.f() * TAU;
    let color = rgb([0x716d60, 0x625e56, 0x524e4b, 0x786f62, 0x60615b][(rng.f() * 5.) as usize]);
    let mut last = [p; 8];
    for row in 0..3 {
        let mut ring = [p; 8];
        for (i, v) in ring.iter_mut().enumerate() {
            let angle = a + i as f32 * TAU / 8. + rng.diff() * 0.12;
            let s = [0.84, 1., 0.61][row] * (1. + rng.diff() * 0.17);
            let x = angle.cos() * s;
            let h = [-1.08, 0.12, 0.68][row] + k * x + rng.diff() * 0.213;
            *v = p + vec3(x, h, s * angle.sin()) * scale;
        }
        for i in 0..8 {
            let j = (i + 1) % 8;
            if row > 0 {
                m.quad(last[i], ring[i], ring[j], last[j], color, -14.);
            }
            if row == 2 {
                m.tri(ring[i], p + Vec3::Y * scale.y * 0.81, ring[j], color, -14.);
            }
        }
        last = ring;
    }
    for v in &mut m.0[start..] {
        let outward = ((v.pos - p) / (scale * scale)).normalize_or_zero();
        if v.normal.dot(outward) < 0. {
            v.normal = -v.normal;
        }
        v.normal = v.normal.lerp(outward, 0.48).normalize_or_zero();
    }
}
pub fn banks() -> Mesh {
    let mut m = Mesh::default();
    let mut rng = Rng(93071);
    for side in [-1., 1.] {
        for j in -120..120 {
            let z = j as f32 * 0.25;
            let p = |d: f32, t: f32| {
                let x = 3. + bank(t) + side * d;
                vec3(x, surface(x, t), t)
            };
            let mut d = 1.75;
            for k in 0..100 {
                let next = if k < 22 {
                    d + 0.125
                } else if k < 38 {
                    d + 0.1875
                } else {
                    d + 0.5
                };
                let (c, mat) = if k < 22 {
                    (rgb(0x756042), -15.)
                } else {
                    (Vec3::ONE, -3.)
                };
                m.quad(
                    p(d, z),
                    p(d, z + 0.25),
                    p(next, z + 0.25),
                    p(next, z),
                    c,
                    mat,
                );
                d = next;
            }
            for _ in 0..12 {
                let t = z + rng.f() * 0.25;
                let d = 2.89 + rng.f() * 1.91;
                let a = p(d, t);
                let scale =
                    0.06 + (0.236 + 0.11 * (z * 2.7 + side).sin()) * smooth((t - 2.5).abs() - 1.14);
                let r = 0.016 + rng.f().powi(2) * scale;
                if a.y > LEVEL - r && ((t - 2.5).abs() > 1.4 || a.y < -r - 0.16) {
                    boulder(&mut m, a - Vec3::Y * r * 0.17, r, &mut rng);
                }
            }
            if (z - 2.5).abs() > 1.88 && rng.f() < 0.17 {
                let base = p(4.17 + rng.f() * 0.24, z);
                m.leaves(
                    base,
                    0.19 + 0.21 * rng.f(),
                    if j % 3 == 0 { 0x9c461d } else { 0x686735 },
                    &mut rng,
                    84,
                );
            }
        }
    }
    m
}
