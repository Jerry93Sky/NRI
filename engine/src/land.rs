use crate::assets::*;
use glam::*;
use std::f32::consts::TAU;
pub fn rgb(c: u32) -> Vec3 {
    (vec3((c >> 16) as f32, ((c >> 8) & 255) as f32, (c & 255) as f32) / 255.).powf(2.2)
}
pub fn bank(z: f32) -> f32 {
    if z < -6. {
        ((-z - 6.) * 0.23).powf(1.16)
    } else if z > 5. {
        -((z - 5.) * 0.21).powf(1.17)
    } else {
        0.
    }
}
pub fn height(x: f32, z: f32) -> f32 {
    if (z - 2.5).abs() < 1.28 && (x - 3.).abs() < 4.94 {
        0.194 * (1. - ((x - 3.) / 4.94).powi(2))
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
        let first = self.0.len();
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
        // Map grain along the long axis of each beam, including the arch braces.
        let shift = vec2(a.dot(vec3(0.74, 1.3, 0.5)), a.dot(vec3(0.81, 2.1, 1.62)));
        for v in &mut self.0[first..] {
            let d = v.pos - a;
            v.uv = shift
                + vec2(
                    d.dot(axis) * 0.38,
                    d.dot(x.normalize() + y.normalize()) * 1.12,
                );
            v.mat = if col == 0x342c28 || col == 0x302a21 {
                -11.
            } else {
                -7.
            };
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

struct Rng(u32);
impl Rng {
    fn f(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223);
        (self.0 >> 8) as f32 / 16777216.
    }
    fn diff(&mut self) -> f32 {
        self.f() * 2. - 1.
    }
}
impl Mesh {
    fn tube(&mut self, a: Vec3, b: Vec3, r: f32, end: f32, c: u32, mat: f32) {
        let axis = (b - a).normalize();
        let x = axis
            .cross(if axis.y.abs() > 0.96 {
                Vec3::Z
            } else {
                Vec3::Y
            })
            .normalize();
        let y = axis.cross(x);
        let unit = |k: i32| x * (k as f32 * 0.7853982).cos() + y * (k as f32 * 0.7853982).sin();
        for j in 0..8 {
            let (p, q) = (unit(j), unit(j + 1));
            self.quad(a + p * r, a + q * r, b + q * end, b + p * end, rgb(c), mat);
        }
    }
    fn brick(&mut self, p: Vec3, d: Vec3, col: u32) {
        let k = d * 0.5;
        let r = k.min_element() * 0.29;
        let loop_at = |h: f32, inset: f32| {
            let a = k.x - inset;
            let b = k.z - inset;
            let o = r * 0.74;
            [
                (a - o, b),
                (-a + o, b),
                (-a, b - o),
                (-a, -b + o),
                (-a + o, -b),
                (a - o, -b),
                (a, -b + o),
                (a, b - o),
            ]
            .map(|(x, z)| p + vec3(x, h, z))
        };
        let bot = loop_at(-k.y, 0.);
        let mid = loop_at(k.y - r, 0.);
        let top = loop_at(k.y, r);
        for j in 0..8 {
            let i = (j + 1) % 8;
            let c = rgb(col);
            self.quad(bot[j], bot[i], mid[i], mid[j], c, -8.);
            self.quad(mid[j], mid[i], top[i], top[j], c, -8.);
            self.tri(top[j], top[i], p + Vec3::Y * k.y, c, -8.);
        }
    }
    fn spray(&mut self, p: Vec3, size: f32, tile: usize, rng: &mut Rng) {
        let start = rng.f() * TAU;
        let tint = vec3(0.62, 0.56, 0.45) * (0.6 + rng.f() * 0.65);
        for k in 0..3 {
            let angle = start + k as f32 * 1.047;
            let right = vec3(angle.cos(), 0., angle.sin()) * size;
            let up = Vec3::Y * size * (0.83 + 0.28 * rng.f());
            let lean = right.cross(Vec3::Y) * rng.diff() * 0.35;
            let point = |u: f32, t: f32| p + right * (u - 0.5) + up * t + lean * t * t;
            for step in 0..2 {
                let t = step as f32 * 0.5;
                let first = self.0.len();
                self.quad(
                    point(0., t),
                    point(1., t),
                    point(1., t + 0.5),
                    point(0., t + 0.5),
                    tint,
                    -9.,
                );
                for v in &mut self.0[first..] {
                    let d = v.pos - p;
                    let h = d.y / up.y;
                    let u = d.dot(right) / right.length_squared() + 0.5;
                    v.uv = (vec2((tile % 4) as f32, (tile / 4) as f32)
                        + 0.015
                        + vec2(u, 1. - h) * 0.97)
                        / vec2(4., 2.);
                    v.tint *= 0.39 + h * 0.8;
                    v.normal = (v.normal + Vec3::Y * 0.65).normalize();
                }
            }
        }
    }
    fn leaves(&mut self, base: Vec3, r: f32, color: u32, rng: &mut Rng, count: usize) {
        for _ in 0..count {
            let a = rng.f() * TAU;
            let h = rng.diff();
            let d = (1. - h * h).sqrt();
            let v = vec3(d * a.cos(), h, d * a.sin());
            let p = base + v * r * (0.4 + rng.f() * 0.6);
            let side = vec3(-a.sin(), rng.diff(), a.cos()) * r * (0.042 + rng.f() * 0.094);
            let tip = p + v * r * 0.21 - Vec3::Y * r * 0.1;
            let tint = rgb(color) * (0.64 + 0.59 * rng.f() + h * 0.22);
            self.tri(p - side, p + side, tip, tint, -4.);
            self.tri(p + side, p - side, p - v * r * 0.144, tint, -4.);
        }
    }
}
pub fn tree(willow: bool) -> Mesh {
    let mut m = Mesh::default();
    let mut rng = Rng(75816);
    let bark = 0x493728;
    for j in 0..10 {
        let a = j as f32 * 2.4;
        let root = vec3(a.cos(), 0., a.sin());
        m.tube(
            root * (0.64 + rng.f() * 0.47) - Vec3::Y * 0.085,
            Vec3::Y * 0.32,
            0.032,
            0.162,
            bark,
            -12.,
        );
    }
    let knot = vec3(0.214, 1.31, -0.128);
    m.tube(Vec3::Y * -0.19, knot, 0.298, 0.205, bark, -12.);
    for j in 0..13 {
        let a = j as f32 * 2.4;
        let dir = vec3(a.sin(), 0., a.cos());
        let b = dir * (1.44 - j as f32 * 0.084) * (0.74 + 0.46 * rng.f())
            + Vec3::Y * (2.15 + j as f32 * 0.162);
        let joint = knot.lerp(b, 0.55) + dir * 0.28 - Vec3::Y * 0.108;
        m.tube(knot, joint, 0.115, 0.08, bark, -12.);
        m.tube(joint, b, 0.083, 0.045, bark, -12.);
        for k in 0..4 {
            let p = b + vec3(rng.diff() * 0.52, rng.f() * 0.452, rng.diff() * 0.59);
            m.tube(b, p, 0.038, 0.009, bark, -12.);
            let col = if willow {
                [0x697337, 0x697333, 0x889343, 0x989d47][k]
            } else {
                [0xa04d19, 0xa36b1e, 0x7d6624, 0xb47c2d][(j + k) % 4]
            };
            m.leaves(p, 0.675, col, &mut rng, if willow { 49 } else { 88 });
            if willow {
                for _ in 0..8 {
                    let q = p
                        + dir * (0.27 + rng.f() * 0.283)
                        + vec3(rng.diff() * 0.32, 0., rng.diff() * 0.32);
                    let h = (0.57 + rng.f() * 0.425) * q.y;
                    let strand = |s: f32| {
                        q + dir * (0.38 * (s * 2.39).sin() + 0.037 * (s * 23.).sin())
                            - Vec3::Y * s * h
                    };
                    m.tube(p, q, 0.021, 0.009, bark, -12.);
                    for l in 0..12 {
                        m.tube(
                            strand(l as f32 / 12.),
                            strand((l + 1) as f32 / 12.),
                            0.009,
                            0.006,
                            0x636536,
                            -4.,
                        );
                    }
                    for l in 0..60 {
                        let f = l as f32 / 60.;
                        let base = strand(f);
                        let a = rng.f() * TAU;
                        let side = vec3(a.cos(), 0., a.sin());
                        let tip = base + side * (0.038 + rng.f() * 0.083) - Vec3::Y * 0.161;
                        let w = side.cross(Vec3::Y) * (0.009 + rng.f() * 0.009);
                        m.tri(base - w, tip, base + w, rgb(col) * (0.49 + rng.f()), -4.);
                    }
                }
            }
        }
    }
    m
}
pub fn lamp() -> Mesh {
    let mut m = Mesh::default();
    let beam = 0x533721;
    m.beam(Vec3::ZERO, Vec3::Y * 2.01, 0.108, 0.107, beam);
    m.beam(
        vec3(-0.18, 1.86, 0.),
        vec3(0.522, 1.86, 0.),
        0.076,
        0.084,
        beam,
    );
    m.beam(
        vec3(0., 1.43, 0.),
        vec3(0.306, 1.852, 0.),
        0.055,
        0.052,
        beam,
    );
    for h in [0.161, 0.232, 1.36, 1.751, 1.939] {
        m.beam(Vec3::Y * h, Vec3::Y * (h + 0.042), 0.128, 0.128, 0x302a21);
    }

    m.brick(vec3(0., 0.062, 0.), vec3(0.237, 0.126, 0.237), 0x726758);
    m.tube(
        vec3(0.386, 1.62, 0.),
        vec3(0.386, 1.88, 0.),
        0.013,
        0.013,
        0x251e19,
        0.,
    );
    let p = vec3(0.386, 1.465, 0.);
    m.beam(
        p - Vec3::Y * 0.139,
        p + Vec3::Y * 0.139,
        0.178,
        0.177,
        0xffcf73,
    );
    for v in m.0.iter_mut().rev().take(36) {
        v.mat = -5.;
    }
    for x in [-0.092, 0.092] {
        for z in [-0.092, 0.092] {
            m.beam(
                p + vec3(x, -0.162, z),
                p + vec3(x, 0.162, z),
                0.018,
                0.018,
                0x402811,
            );
        }
    }
    for h in [-0.158, 0.158] {
        m.beam(
            p + vec3(-0.124, h, 0.),
            p + vec3(0.124, h, 0.),
            0.248,
            0.035,
            0x3e2e1d,
        );
    }
    m.tube(
        p + Vec3::Y * 0.183,
        p + Vec3::Y * 0.248,
        0.16,
        0.02,
        0x432d1b,
        0.,
    );
    m
}
pub fn ford() -> Mesh {
    let mut m = Mesh::default();
    let mut rng = Rng(947814);
    for j in -120..120 {
        let z = j as f32 * 0.25;
        let p = |i: f32, f: f32, h: f32| vec3(i + bank(z + f), h, z + f);
        m.quad(
            p(-1.72, 0., -1.071),
            p(-1.72, 0.25, -1.071),
            p(7.72, 0.25, -1.071),
            p(7.72, 0., -1.071),
            Vec3::ONE,
            -2.,
        );
        for (x, s) in [(-1.5, -1.), (7.5, 1.)] {
            m.quad(
                p(x, 0., 0.),
                p(x, 0.25, 0.),
                p(x + 35. * s, 0.25, 0.),
                p(x + 35. * s, 0., 0.),
                Vec3::ONE,
                -3.,
            );
            m.quad(
                p(x, 0., 0.),
                p(x, 0.25, 0.),
                p(x - s * 0.134, 0.25, -1.45),
                p(x - s * 0.134, 0., -1.45),
                rgb(0x483e30),
                -8.,
            );
            for k in 0..3 {
                let r = 0.103 + rng.f().powi(2) * 0.461;
                let mut h = -1.094 + k as f32 * 0.392;
                if (z - 2.5).abs() < 1.9 {
                    h = h.min(-0.16 - r * 0.86);
                }
                let pos = p(
                    x - s * (0.21 - 0.28 * h + rng.diff() * 0.247),
                    rng.f() * 0.25,
                    h,
                );
                m.oval(
                    pos,
                    vec3(r * 1.07, r * 0.86, r),
                    [0x776b59, 0x554e46, 0x56514c, 0x625e55][(rng.f() * 4.) as usize],
                    -8.,
                    8,
                );
            }
            if (z - 2.5).abs() > 1.39 {
                let r = 0.137 + rng.f() * 0.356;
                m.oval(p(x, 0.128, -0.216), vec3(r * 1.45, r, r), 0x514f47, -8., 8);
                if rng.f() < 0.52 {
                    let b = p(x + s * 0.36, 0.027, 0.093);
                    m.leaves(
                        b,
                        0.34,
                        if j % 3 == 0 { 0x9c461d } else { 0x596323 },
                        &mut rng,
                        92,
                    );
                }
            }
        }
    }
    // Staggered courses of hand-cut, chamfered stones. Joints expose the darker bed.
    let mut paving = Rng(7003);
    for row in -42..54 {
        let z = 2.5 + row as f32 * 0.182;
        let mut x = -13.25 + paving.diff() * 0.108;
        let mut previous = 0.28;
        while x < 14. {
            let width = 0.228 + paving.f() * 0.104;
            x += (width + previous) * 0.5;
            previous = width;
            let turn = ((x - 7.85) / 5.45).clamp(0., 1.) - ((-x - 2.) / 4.).clamp(0., 1.);
            let lane = z
                + 0.48 * turn * turn
                + 0.094 * (x * 1.16).sin()
                + 0.049 * (z * 2.7 + x * 0.56).cos();
            let edge = (z - 2.5).abs() - 1.02;
            let street = (x + 7.).abs() - 1.06;
            let side = (x - 13.3).abs() - 0.94;
            let junction = edge.min(street).min(side)
                - 0.35 * (1. - ((edge - street).abs() / 0.96).min(1.)).powi(2);
            if junction > paving.diff() * 0.126
                || (x > -2.04 && x < 8.06)
                || (x < 0. && lane < 0.09)
                || lane > 8.6
                || (x > 0. && lane < -2.95)
            {
                continue;
            }
            let center = vec3(x, -0.032 + paving.diff() * 0.004, lane);
            let start = m.0.len();
            m.brick(center, vec3(width - 0.008, 0.084, 0.177), 0x81786d);
            let shade = (0.59 + 0.68 * paving.f())
                * vec3(0.95 + paving.f() * 0.15, 1., 0.9 + paving.f() * 0.19);
            let skew = paving.diff() * 0.044;
            for v in &mut m.0[start..] {
                v.mat = -13.;
                v.pos.z += (v.pos.x - x) * skew;
                let corner = (v.pos.x * 42. + v.pos.z * 28.).sin();
                v.pos.x += 0.006 * corner;
                v.pos.z += 0.006 * (v.pos.x * 29. - v.pos.z * 37.).cos();
                v.tint *= shade;
            }
        }
    }
    for _ in 0..65600 {
        let x = rng.diff() * 19.;
        let z = rng.diff() * 17.;
        let d = x - bank(z) - 3.;
        if d.abs() < 4.41
            || (z - 2.5).abs() < 1.32
            || (x + 7.).abs() < 1.29 && z > 0.
            || (x - 13.4).abs() < 1.23
            || (x > 11. && x < 17.4 && z < 5. && z > -3.)
        {
            continue;
        }
        let p = vec3(x, -0.011, z);
        let c = rgb([0x626e2b, 0x525722, 0x8c873c, 0x6a6129][(rng.f() * 4.) as usize]);
        for _ in 0..4 {
            m.tri(
                p,
                p + vec3(0.018, 0., 0.012),
                p + vec3(
                    rng.diff() * 0.081,
                    0.046 + rng.f() * 0.122,
                    rng.diff() * 0.099,
                ),
                c,
                -4.,
            )
        }
        if rng.f() < 0.068 {
            m.oval(
                p + Vec3::Y * 0.143,
                Vec3::splat(0.032),
                if rng.f() < 0.5 { 0xd5923b } else { 0x9d88b9 },
                0.,
                4,
            )
        }
    }
    // Banks grow in irregular drifts, with reeds nearest the water.
    for side in [-1f32, 1.] {
        for _ in 0..230 {
            let z = rng.diff() * 12.;
            if (z - 2.5).abs() < 1.65 {
                continue;
            }
            let x = 3. + bank(z) + side * (4.59 + rng.f().powi(2) * 2.65);
            let tile = [4, 5, 5, 6, 7, 2, 4, 5][(rng.f() * 8.) as usize];
            for _ in 0..(2 + (rng.f() * 6.) as i32) {
                let base = vec3(x + rng.diff() * 0.24, -0.014, z + rng.diff() * 0.27);
                let scale = 0.13 + rng.f().powi(2) * 0.49;
                m.spray(base, scale, tile, &mut rng);
            }
        }
    }
    for x in [-1.97f32, 7.97] {
        for z in [1.32, 3.68] {
            for k in 0..5 {
                let p = vec3(x + (k as f32 * 0.56 + 0.32) * (x - 3.).signum(), 0.012, z);
                let top = p + vec3(
                    rng.diff() * 0.016,
                    0.55 + rng.diff() * 0.044,
                    rng.diff() * 0.018,
                );
                m.beam(p, top, 0.105, 0.106, 0x5c4331);
                m.brick(top, vec3(0.119, 0.038, 0.12), 0x72604a);
                m.beam(
                    p + Vec3::Y * 0.462,
                    p + Vec3::Y * 0.501,
                    0.12,
                    0.12,
                    0x342c28,
                );
                for h in [0.164, 0.41] {
                    m.oval(
                        p + vec3(0., h, 0.057),
                        vec3(0.014, 0.014, 0.009),
                        0x292522,
                        -11.,
                        6,
                    );
                }
                if k < 4 {
                    for h in [0.164, 0.41] {
                        m.beam(
                            p + Vec3::Y * h,
                            p + vec3(0.56 * (x - 3.).signum(), h, 0.),
                            0.049,
                            0.079,
                            0x75614b,
                        );
                    }
                }
            }
        }
    }
    for _ in 0..5040 {
        let x = rng.diff() * 13.;
        let z = rng.diff() * 10.;
        let h = height(x, z);
        if (x - bank(z) - 3.).abs() < 4.5 && (z - 2.5).abs() > 1.13 {
            continue;
        }
        if h > 0. && (z - 2.5).abs() < 0.863 && rng.f() > 0.077 {
            continue;
        }
        let p = vec3(x, h + if h > 0. { 0.012 } else { 0.016 }, z);
        let a = rng.f() * TAU;
        let dir = vec3(a.cos(), 0., a.sin()) * (0.024 + rng.f() * 0.039);
        let perp = dir.cross(Vec3::Y);
        let tint = rgb([0xa7632a, 0x743c1a, 0xb88938, 0x78542e][(rng.f() * 4.) as usize]);
        for s in [-1., 1.] {
            let side = p + perp * s * 0.56;
            m.tri(
                p - dir * 0.82,
                side,
                p + dir * 0.41 + Vec3::Y * 0.01,
                tint,
                -4.,
            );
            m.tri(
                p + dir * 0.41 + Vec3::Y * 0.01,
                side,
                p + dir,
                tint * 0.87,
                -4.,
            );
        }
    }
    m
}

pub fn marker() -> Mesh {
    let mut m = Mesh::default();
    let p = |i: usize, r: f32| {
        let a = i as f32 * TAU / 64.;
        vec3(r * a.cos(), 0.031, r * a.sin())
    };
    for j in 0..64 {
        if j % 16 != 0 {
            m.quad(
                p(j, 0.258),
                p(j + 1, 0.258),
                p(j + 1, 0.273),
                p(j, 0.273),
                Vec3::ONE,
                -6.,
            );
        }
    }
    m
}
pub fn crossing(stone: bool) -> Mesh {
    let mut m = Mesh::default();
    let mut rng = Rng(389611);
    let plank = 0x725441;
    let grey = 0x796f63;
    for i in 0..59 {
        let x = -1.935 + (i as f32 + 0.5) * 9.87 / 59.;
        let y = height(x, 2.5);
        let mark = m.0.len();
        if stone {
            for j in 0..6 {
                m.brick(
                    vec3(x, y - 0.092, 1.56 + j as f32 * 0.376),
                    vec3(0.166, 0.184, 0.375),
                    grey,
                )
            }
        } else {
            m.beam(
                vec3(
                    x,
                    y - 0.069 + rng.diff() * 0.006,
                    1.362 + rng.diff() * 0.022,
                ),
                vec3(
                    x,
                    y - 0.069 + rng.diff() * 0.006,
                    3.638 + rng.diff() * 0.024,
                ),
                0.158 + rng.f() * 0.007,
                0.137,
                plank,
            );
            for end in [1.4, 3.6] {
                if rng.f() < 0.56 {
                    let p = vec3(x + rng.diff() * 0.06, y + 0.006, end);
                    let tip = p + vec3(
                        rng.diff() * 0.021,
                        0.,
                        (2.5 - end) * (0.05 + 0.35 * rng.f()),
                    );
                    m.tri(
                        p - Vec3::X * 0.004,
                        p + Vec3::X * 0.004,
                        tip,
                        rgb(0x261e1b),
                        0.,
                    );
                }
            }
            for z in [1.525, 3.475] {
                m.oval(
                    vec3(x, y + 0.002, z),
                    vec3(0.019, 0.007, 0.019),
                    0x241e1b,
                    0.,
                    6,
                );
            }
            let v = 0.66 + 0.54 * rng.f();
            for vert in &mut m.0[mark..mark + 36] {
                vert.mat = -7.;
                vert.tint *= v;
            }
        }
    }
    for z in [1.428, 3.572] {
        for i in 0..=6 {
            let x = -1.92 + 1.64 * i as f32;
            let p = vec3(x, height(x, z), z);
            if stone {
                m.brick(p + Vec3::Y * 0.23, vec3(0.244, 0.673, 0.263), grey);
                m.brick(p + Vec3::Y * 0.572, vec3(0.296, 0.083, 0.301), grey);
            } else {
                let start = m.0.len();
                m.beam(
                    p - Vec3::Y * 0.43,
                    p + Vec3::Y * 0.623,
                    0.153,
                    0.143,
                    0x563e2b,
                );
                for v in &mut m.0[start..] {
                    v.mat = -7.;
                }
                m.brick(p + Vec3::Y * 0.634, vec3(0.166, 0.037, 0.164), 0x675341);
                for dir in [-1., 1.] {
                    if (i == 0 && dir < 0.) || (i == 6 && dir > 0.) {
                        continue;
                    }
                    m.beam(
                        p - Vec3::Y * 0.498,
                        p + vec3(0.54 * dir, -0.159, 0.),
                        0.105,
                        0.113,
                        0x553e2d,
                    );
                }
                for h in [-0.22, 0.136, 0.431] {
                    m.oval(
                        p + vec3(0., h, 0.079),
                        vec3(0.018, 0.018, 0.012),
                        0x27221e,
                        -11.,
                        8,
                    );
                }
                for y in [0.012, 0.461, 0.576] {
                    m.beam(
                        p + Vec3::Y * y,
                        p + Vec3::Y * (y + 0.032),
                        0.161,
                        0.161,
                        0x342c28,
                    );
                }
            }
            if i < 6 {
                let q = vec3(x + 1.64, height(x + 1.64, z), z);
                if !stone {
                    let a = m.0.len();
                    for h in [-0.213, 0.145, 0.439] {
                        m.beam(
                            p + Vec3::Y * h,
                            q + Vec3::Y * h,
                            0.107,
                            if h < 0. { 0.214 } else { 0.068 },
                            0x604938,
                        );
                    }
                    for v in &mut m.0[a..] {
                        v.mat = -7.;
                    }
                } else {
                    for a in 0..4 {
                        for b in 0..3 {
                            m.brick(
                                p.lerp(q, (a as f32 + 0.5) * 0.25)
                                    + Vec3::Y * (b as f32 * 0.144 + 0.072),
                                vec3(0.412, 0.145, 0.202),
                                grey,
                            );
                        }
                    }
                }
            }
        }
        for i in 0..3 {
            let center = -0.28 + 3.28 * i as f32;
            let arch = |t: f32| {
                vec3(
                    center + t * 1.65,
                    height(center, 2.5) - 0.296 - 0.81 * t * t,
                    z,
                )
            };
            for j in 0..16 {
                let t = j as f32 * 0.125 - 1.;
                if stone {
                    let p = arch(t);
                    let q = arch(t + 0.125);
                    let a = p.with_y(height(p.x, 2.5));
                    let b = q.with_y(height(q.x, 2.5));
                    m.quad(p, q, b, a, rgb(0x70685a), -8.);
                    m.beam(p, q, 0.223, 0.181, grey)
                } else {
                    m.beam(arch(t), arch(t + 0.125), 0.133, 0.128, 0x593e29);
                }
            }
        }
    }
    for x in [-1.84, 1.36, 4.64, 7.84] {
        for row in 0..6 {
            for j in 0..6 {
                let y = -1.206 + row as f32 * 0.181;
                m.brick(
                    vec3(x, y, 1.42 + j as f32 * 0.43),
                    vec3(if row == 0 { 0.74 } else { 0.568 }, 0.186, 0.432),
                    if row <= 1 { 0x5d603c } else { grey },
                );
            }
        }
        m.brick(vec3(x, -0.238, 2.5), vec3(0.635, 0.173, 2.71), grey);
    }
    let start = m.0.len();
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
    for v in &mut m.0[start..] {
        v.pos.x += 4.9;
    }
    m
}
