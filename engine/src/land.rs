use crate::assets::*;
use glam::*;
use std::f32::consts::TAU;
pub fn rgb(c: u32) -> Vec3 {
    (vec3((c >> 16) as f32, ((c >> 8) & 255) as f32, (c & 255) as f32) / 255.).powf(2.2)
}
pub fn bank(z: f32) -> f32 {
    if z < -6. {
        ((-z - 6.) * 0.33).powf(1.34)
    } else if z > 5. {
        -((z - 5.) * 0.32).powf(1.28)
    } else {
        0.
    }
}
pub fn height(x: f32, z: f32) -> f32 {
    if (z - 2.5).abs() < 1.53 && (x - 3.).abs() < 2.63 {
        0.238 * (1. - ((x - 3.) / 2.63).powi(2))
    } else {
        0.
    }
}
impl Mesh {
    pub fn tri(&mut self, a: Vec3, b: Vec3, c: Vec3, color: Vec3, m: f32) {
        let normal = (b - a).cross(c - a).normalize_or_zero();
        for pos in [a, b, c] {
            self.0.push(Vertex {
                pos,
                normal,
                tint: color,
                uv: vec2(pos.x, pos.z),
                mat: m,
            })
        }
    }
    fn quad(&mut self, a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: Vec3, m: f32) {
        self.tri(a, b, c, col, m);
        self.tri(a, c, d, col, m)
    }
    fn beam(&mut self, a: Vec3, b: Vec3, w: f32, h: f32, col: u32) {
        let axis = (b - a).normalize();
        let x = axis
            .cross(if axis.y.abs() > 0.99 {
                Vec3::Z
            } else {
                Vec3::Y
            })
            .normalize()
            * w
            * 0.5;
        let y = axis.cross(x).normalize() * h * 0.5;
        let mut corners = [x + y, y - x, -x - y, x - y];
        for _ in 0..4 {
            let p = corners[0];
            let q = corners[1];
            self.quad(a + p, a + q, b + q, b + p, rgb(col), 0.);
            corners.rotate_left(1);
        }
        for o in [a, b] {
            self.quad(o + x + y, o + y - x, o - x - y, o + x - y, rgb(col), 0.)
        }
    }
    pub fn oval(&mut self, o: Vec3, r: Vec3, col: u32, m: f32, n: usize) {
        let pt = |i: usize, j: usize| {
            let a = TAU * i as f32 / n as f32;
            let b = TAU * (j as f32 / (n / 2) as f32 - 0.5) * 0.5;
            o + r * vec3(a.cos() * b.cos(), b.sin(), a.sin() * b.cos())
        };
        for i in 0..n {
            for j in 0..n / 2 {
                self.quad(
                    pt(i, j),
                    pt(i, j + 1),
                    pt(i + 1, j + 1),
                    pt(i + 1, j),
                    rgb(col) * (0.86 + 0.14 * ((i * 19 + j * 31) as f32).sin()),
                    m,
                )
            }
        }
    }
}
pub fn tree() -> Mesh {
    let mut m = Mesh::default();
    let mut seed = 3898732u32;
    let mut rnd = || {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        (seed >> 8) as f32 / 16777216.
    };
    for j in 0..7 {
        let a = j as f32 * 0.9;
        m.beam(
            vec3(a.cos() * 0.47, 0.019, a.sin() * 0.47),
            vec3(0.039, 0.53, 0.),
            0.085,
            0.106,
            0x443222,
        );
    }
    m.beam(Vec3::ZERO, vec3(0.116, 1.81, 0.062), 0.205, 0.204, 0x493122);
    m.beam(
        vec3(0.116, 1.81, 0.062),
        vec3(-0.083, 3.54, 0.18),
        0.141,
        0.129,
        0x5b4731,
    );
    for j in 0..22 {
        let a = j as f32 * 2.39;
        let b =
            vec3(a.sin(), 0., a.cos()) * (1. - (j as f32 / 22.).powi(3)) * (0.62 + rnd() * 0.65)
                + Vec3::Y * (1.71 + j as f32 * 0.098);
        let base = Vec3::Y * (b.y - 0.79) + vec3(0.066, 0., 0.07);
        let joint = base.lerp(b, 0.52) - Vec3::Y * 0.119;
        m.beam(base, joint, 0.081, 0.078, 0x50371f);
        m.beam(joint, b, 0.048, 0.045, 0x674428);
        let c = [0x658033, 0x707c27, 0x96a242, 0x91a134, 0x99a03a][j % 5];
        m.oval(b, vec3(0.54, 0.467, 0.54), c, -4., 6);
        for _ in 0..53 {
            let t = rnd() * TAU;
            let h = rnd() * 2. - 1.;
            let d = (1. - h * h).sqrt();
            let v = vec3(d * t.cos(), h, d * t.sin());
            let u = b + v * (0.448 + 0.275 * rnd());
            let side = vec3(-t.sin(), 0.37, t.cos()) * (0.061 + 0.11 * rnd());
            let tint = rgb(c) * (0.63 + rnd() * 0.72 + h * 0.39);
            m.tri(
                u + v * 0.188,
                u - side,
                u + side - Vec3::Y * 0.114,
                tint,
                -4.,
            );
            m.tri(
                u - side,
                u - v * 0.194 + Vec3::Y * 0.158,
                u + side - Vec3::Y * 0.114,
                tint * 0.854,
                -4.,
            );
        }
    }
    m
}
pub fn lamp() -> Mesh {
    let mut m = Mesh::default();
    m.beam(Vec3::ZERO, Vec3::Y * 1.98, 0.082, 0.082, 0x51341e);
    m.beam(
        vec3(-0.25, 1.88, 0.),
        vec3(0.375, 1.88, 0.),
        0.082,
        0.082,
        0x533b25,
    );
    m.beam(
        vec3(0.263, 1.58, 0.),
        vec3(0.263, 1.88, 0.),
        0.031,
        0.031,
        0x221b0e,
    );
    m.oval(
        vec3(0.263, 1.54, 0.),
        vec3(0.11, 0.18, 0.11),
        0xffcf73,
        -5.,
        10,
    );
    for h in [1.36, 1.71] {
        m.beam(
            vec3(0.138, h, 0.),
            vec3(0.39, h, 0.),
            0.239,
            0.051,
            0x503422,
        );
    }
    m
}
pub fn ford() -> Mesh {
    let mut m = Mesh::default();
    let mut seed = 174548u32;
    let mut rnd = || {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        (seed >> 8) as f32 / 16777216.
    };
    for j in -120..120 {
        let z = j as f32 * 0.25;
        let p = |i: f32, f: f32, h: f32| vec3(i + bank(z + f), h, z + f);
        m.quad(
            p(0.72, 0., -0.092),
            p(0.72, 0.25, -0.092),
            p(5.28, 0.25, -0.092),
            p(5.28, 0., -0.092),
            rgb(0x206a70),
            -2.,
        );
        for (a, b) in [(-34., 1.), (5., 34.)] {
            m.quad(
                p(a, 0., 0.),
                p(a, 0.25, 0.),
                p(b, 0.25, 0.),
                p(b, 0., 0.),
                Vec3::ONE,
                -3.,
            );
        }
        for x in [1., 5.] {
            let r = 0.074 + rnd() * 0.22;
            m.oval(
                p(x + (rnd() - 0.5) * 0.273, 0., -0.032),
                vec3(r, 0.48 * r, r),
                [0x807460, 0x786952, 0x615e52][(rnd() * 3.) as usize],
                0.,
                6,
            );
            if rnd() < 0.57 && (z - 2.5).abs() > 1.71 {
                for _ in 0..13 {
                    let a = p(x + rnd() * 0.355 - 0.18, rnd() * 0.18, -0.045);
                    m.tri(
                        a,
                        a + Vec3::X * 0.036,
                        a + vec3(rnd() * 0.18, 0.22 + rnd() * 0.416, rnd() * 0.18),
                        rgb(0x97a544),
                        0.,
                    )
                }
            }
        }
    }
    for _ in 0..19500 {
        let x = rnd() * 34. - 17.;
        let z = rnd() * 32. - 16.;
        if ((x - bank(z)) - 3.).abs() < 2.26
            || (z - 2.5).abs() < 1.53
            || (x + 10.).abs() < 1.
            || ((x - 8.).abs() < 1.)
            || ((x + 5.5).abs() < 1.42 && z > 0.)
            || (x > 4.9 && x < 12. && z < 5. && z > -3.)
        {
            continue;
        }
        let p = vec3(x, 0., z);
        let c = rgb([0x84a344, 0x617731, 0xb7af52][(rnd() * 3.) as usize]);
        for _ in 0..3 {
            m.tri(
                p,
                p + vec3(0.032, 0., 0.019),
                p + vec3(
                    rnd() * 0.18 - 0.09,
                    0.06 + rnd() * 0.19,
                    rnd() * 0.197 - 0.09,
                ),
                c,
                0.,
            )
        }
        if rnd() < 0.037 {
            m.oval(
                p + Vec3::Y * 0.181,
                Vec3::splat(0.047),
                if rnd() < 0.43 { 0xffbc2c } else { 0xffeee0 },
                0.,
                4,
            )
        }
    }
    m
}
pub fn crossing() -> Mesh {
    let mut m = Mesh::default();
    for j in 0..28 {
        let x = 0.37 + (j as f32 + 0.5) * 5.26 / 28.;
        let y = height(x, 2.5);
        m.beam(
            vec3(x, y - 0.07, 1.),
            vec3(x, y - 0.07, 4.),
            0.185,
            0.144,
            [0x94806a, 0x917152, 0x825c40, 0x917351][j % 4],
        );
        for z in [1., 4.] {
            m.beam(
                vec3(x, y - 0.24, z),
                vec3(x, y - 0.02, z),
                0.183,
                0.246,
                0x796d5c,
            );
        }
    }
    for z in [1., 4.] {
        for j in 0..=6 {
            let x = 0.37 + 5.26 * j as f32 / 6.;
            let p = vec3(x, height(x, z), z);
            m.beam(
                p - Vec3::Y * 0.29,
                p + Vec3::Y * 0.757,
                0.122,
                0.122,
                0x604021,
            );
            m.oval(p + Vec3::Y * 0.724, Vec3::splat(0.091), 0xae8242, 0., 6);
            if j < 6 {
                let x2 = x + 5.26 / 6.;
                for h in [0.269, 0.596] {
                    m.beam(
                        p + Vec3::Y * h,
                        vec3(x2, height(x2, z) + h, z),
                        0.072,
                        0.081,
                        0x734823,
                    )
                }
            }
        }
    }
    for v in &mut m.0 {
        v.mat = -7.;
    }
    for j in 0..28 {
        let x = 0.37 + (j as f32 + 0.5) * 5.26 / 28.;
        for z in [1.209, 3.791] {
            m.oval(
                vec3(x, height(x, z) + 0.004, z),
                vec3(0.021, 0.011, 0.021),
                0x382e23,
                0.,
                6,
            );
        }
    }
    for z in [1., 4.] {
        for i in [0, 2, 4, 6] {
            let x = 0.37 + 5.26 * i as f32 / 6.;
            let top = height(x, z);
            for j in 0..4 {
                m.oval(
                    vec3(x, top + 0.429 + j as f32 * 0.033, z),
                    vec3(0.109, 0.026, 0.109),
                    0xb48b51,
                    0.,
                    10,
                );
            }
            for j in 0..2 {
                m.oval(
                    vec3(x, -0.29 + j as f32 * 0.162, z),
                    vec3(0.264, 0.167, 0.247),
                    0x726454,
                    0.,
                    8,
                );
            }
        }
    }
    for i in 0..22 {
        let a = i as f32 * TAU / 22.;
        let p = vec3(8.5 + 0.72 * a.sin(), 0.303, 2.5 + 0.72 * a.cos());
        m.beam(
            p - Vec3::Y * 0.303,
            p + Vec3::Y * 0.303,
            0.239,
            0.21,
            [0x998870, 0x807566, 0x7d6e5f][i % 3],
        );
    }
    for x in [7.77, 9.23] {
        m.beam(
            vec3(x, 0., 2.5),
            vec3(x, 1.945, 2.5),
            0.094,
            0.094,
            0x60422a,
        )
    }
    m.beam(
        vec3(7.5, 1.896, 2.5),
        vec3(9.5, 1.896, 2.5),
        0.133,
        0.128,
        0x513219,
    );
    for s in [-1., 1.] {
        for i in 0..7 {
            let z = 2.5 + s * (i as f32 + 0.5) * 0.136;
            let h = 2.297 - (z - 2.5).abs() * 0.61;
            m.beam(
                vec3(7.36, h, z),
                vec3(9.64, h, z),
                0.165,
                0.062,
                [0x544e49, 0x624f49, 0x574644][i % 3],
            );
        }
        let x = 8.5 + s * 0.74;
        m.beam(
            vec3(x, 2.29, 2.5),
            vec3(x, 1.61, 1.48),
            0.094,
            0.11,
            0x694323,
        );
        m.beam(
            vec3(x, 2.29, 2.5),
            vec3(x, 1.61, 3.52),
            0.094,
            0.11,
            0x694323,
        );
    }
    m.beam(
        vec3(7.66, 1.27, 2.5),
        vec3(9.41, 1.27, 2.5),
        0.091,
        0.089,
        0x593921,
    );
    m.beam(
        vec3(8.44, 0.52, 2.5),
        vec3(8.44, 1.27, 2.5),
        0.025,
        0.025,
        0xd1ae77,
    );
    m.oval(
        vec3(8.5, 0.465, 2.5),
        vec3(0.61, 0.02, 0.61),
        0x1e4644,
        0.,
        16,
    );
    m
}
pub fn hero(blue: bool) -> Mesh {
    let mut m = Mesh::default();
    for s in [-0.092, 0.092] {
        m.beam(
            vec3(s, 0.039, 0.037),
            vec3(s, 0.451, 0.),
            0.126,
            0.125,
            0x44332b,
        );
        m.beam(
            vec3(s * 2., 0.619, 0.),
            vec3(s * 2.57, 0.352, 0.043),
            0.09,
            0.104,
            0x885633,
        );
        m.oval(
            vec3(s * 2., 0.617, 0.),
            vec3(0.113, 0.091, 0.119),
            0xd6ac60,
            0.,
            8,
        );
    }
    m.oval(
        vec3(0., 0.49, 0.),
        vec3(0.209, 0.267, 0.148),
        0x492f20,
        0.,
        12,
    );
    m.oval(
        vec3(0., 0.421, 0.),
        vec3(0.213, 0.043, 0.159),
        0xc7a569,
        0.,
        12,
    );
    m.oval(
        vec3(0., 0.813, 0.),
        vec3(0.132, 0.169, 0.135),
        0xd59467,
        0.,
        12,
    );
    let c = if blue { 0x18466e } else { 0x982e23 };
    m.oval(
        vec3(0., 0.884, -0.029),
        vec3(0.159, 0.153, 0.157),
        c,
        0.,
        12,
    );
    for j in 0..10 {
        let t = j as f32 * 0.2 - 1.;
        let f = |v: f32, h: f32| {
            vec3(
                v * (0.3 - 0.16 * h),
                0.125 + h * 0.606,
                -0.29 + 0.194 * h + 0.032 * (v * 14.).sin() + 0.087 * v * v,
            )
        };
        m.quad(
            f(t, 0.),
            f(t + 0.2, 0.),
            f(t + 0.2, 1.),
            f(t, 1.),
            rgb(c),
            0.,
        );
    }
    for i in 0..48 {
        let f = |i: i32, r: f32| {
            vec3(
                (i as f32 * TAU / 48.).sin() * r,
                0.039,
                (i as f32 * TAU / 48.).cos() * r,
            )
        };
        let col = if blue { 0x61def8 } else { 0xffb539 };
        m.quad(
            f(i, 0.33),
            f(i, 0.36),
            f(i + 1, 0.36),
            f(i + 1, 0.33),
            rgb(col),
            -6.,
        );
    }
    m
}
