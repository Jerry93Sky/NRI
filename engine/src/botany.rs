use super::*;
// Profile rings follow the grain through bends. The seams are duplicated for UV wrapping.
fn limb(m: &mut Mesh, path: &[(Vec3, f32)], sides: usize, seed: f32) {
    let mut smooth = Vec::new();
    for i in 0..path.len() - 1 {
        let a = path[i.saturating_sub(1)].0;
        let b = path[i].0;
        let c = path[i + 1].0;
        let d = path[(i + 2).min(path.len() - 1)].0;
        for j in 0..3 {
            let t = j as f32 / 3.;
            let pos = (b * 2.
                + (c - a) * t
                + (a * 2. - b * 5. + c * 4. - d) * t * t
                + (-a + 3. * b - 3. * c + d) * t * t * t)
                * 0.5;
            smooth.push((pos, path[i].1 * (1. - t) + path[i + 1].1 * t));
        }
    }
    smooth.push(path[path.len() - 1]);
    let path = smooth;
    let mut prior = Vec::new();
    let mut side = Vec3::X;
    let mut distance = 0.;
    for (i, &(p, r)) in path.iter().enumerate() {
        let axis =
            (path[(i + 1).min(path.len() - 1)].0 - path[i.saturating_sub(1)].0).normalize_or_zero();
        if axis.cross(side).length() < 0.02 {
            side = Vec3::Z;
        }
        let across = axis.cross(side).normalize_or_zero();
        side = across.cross(axis);
        if i != 0 {
            distance += p.distance(path[i - 1].0);
        }
        let mut next = Vec::new();
        for j in 0..=sides {
            let u = j as f32 / sides as f32;
            let a = u * TAU;
            let ridge =
                0.087 * (a * 5. + seed + distance).sin() + 0.049 * (a * 9. - distance * 2.).cos();
            let normal = side * a.cos() + across * a.sin();
            let v = Vertex {
                pos: p + normal * r * (1. + ridge),
                normal,
                uv: vec2(u, distance * 0.78 + seed),
                mat: -12.,
                tint: rgb(0x584638) * (0.72 + ridge * 2. + 0.22 * (seed + a).sin()),
            };
            next.push(v);
            if i > 0 && j > 0 {
                m.0.extend([
                    prior[j - 1],
                    prior[j],
                    next[j],
                    prior[j - 1],
                    next[j],
                    next[j - 1],
                ]);
            }
        }
        prior = next;
    }
}
pub(super) fn trunk(m: &mut Mesh, willow: bool) -> Vec3 {
    let mut rng = Rng(9014);
    let knot = if willow {
        vec3(0.39, 1.43, -0.11)
    } else {
        vec3(0.13, 1.48, -0.08)
    };
    let s = if willow { 1. } else { 0.71 };
    limb(
        m,
        &[
            (vec3(0., -0.23, 0.), 0.53 * s),
            (Vec3::ZERO, 0.376 * s),
            (vec3(0.033, 0.21, 0.019), 0.317 * s),
            (vec3(-0.052, 0.48, 0.06), 0.259 * s),
            (vec3(0.062, 0.85, 0.042), 0.25 * s),
            (knot * 0.73, 0.222 * s),
            (knot, 0.196 * s),
            (knot + vec3(0.03, 0.44, 0.06), 0.112 * s),
        ],
        18,
        0.46,
    );
    for j in 0..9 {
        let a = j as f32 * 2.4 + rng.diff() * 0.24;
        let d = vec3(a.sin(), 0., a.cos());
        let lateral = d.cross(Vec3::Y);
        let length = s * (0.64 + rng.f() * 0.72);
        let arc = 0.26 * rng.diff();
        let mut path = vec![];
        for i in 0..=8 {
            let u = i as f32 / 8.;
            let h = 0.28 * (1. - u).powi(4) + 0.083 * (1. - u) - 0.12 * u * u;
            let p = d * (0.117 + length * u)
                + lateral * (arc * (u * 5.).sin() * 0.68 + u * rng.diff() * 0.045)
                + Vec3::Y * h;
            path.push((p, (0.139 * (1. - u).powi(2) + 0.009) * s));
        }
        limb(m, &path, 9, a);
        let t = path[3].0;
        limb(
            m,
            &[
                (t, 0.044),
                (t + lateral * 0.15 + d * 0.14 - Vec3::Y * 0.04, 0.025),
                (t + lateral * 0.24 + d * 0.21 - Vec3::Y * 0.101, 0.011),
            ],
            6,
            a,
        );
    }
    knot
}
pub(super) fn willow() -> Mesh {
    let mut m = Mesh::default();
    let mut rng = Rng(141302);
    let fork = trunk(&mut m, true);
    for i in 0..14 {
        let a = i as f32 * 2.39996;
        let d = vec3(a.cos(), 0., a.sin());
        let side = d.cross(Vec3::Y);
        let length = 0.78 + rng.f() * 1.24;
        let tip = fork + d * length + vec3(0.24, 0.59 + rng.f() * 1.19, 0.);
        let crook = fork.lerp(tip, 0.45) + Vec3::Y * 0.27 + side * rng.diff() * 0.23;
        limb(
            &mut m,
            &[(fork - Vec3::Y * 0.17, 0.123), (crook, 0.089), (tip, 0.036)],
            9,
            a,
        );
        for k in 0..5 {
            let q = tip
                + side * ((k as f32 - 2.) * 0.23)
                + d * rng.f() * 0.46
                + Vec3::Y * rng.diff() * 0.27;
            let hue = [0x69762e, 0x829042, 0x979038, 0x889243, 0x62642c][k];
            let bend = tip.lerp(q, 0.51) + Vec3::Y * 0.095;
            m.tube(tip, bend, 0.037, 0.021, 0x453526, -12.);
            m.tube(bend, q, 0.022, 0.009, 0x453526, -12.);
            m.leaves(bend, 0.365, hue, &mut rng, 84);
            for _ in 0..7 {
                let offset = side * rng.diff() * 0.22 + d * rng.f() * 0.3;
                let opening = (d.dot(vec3(0.64, 0., 0.77)) - 0.41).max(0.) * 1.47;
                let depth = (0.39 + 0.61 * rng.f()) * (q.y - 0.19) * (1. - opening);
                let phase = rng.f() * TAU;
                let sway = 0.089 + rng.f() * 0.21;
                let path = |t: f32| {
                    q + offset * t.sqrt()
                        + d * (sway * (t * 2.1).sin())
                        + side * (0.052 * ((t * 7. + phase).sin() - phase.sin()))
                        - Vec3::Y * t * depth
                };
                for j in 0..9 {
                    let p = path(j as f32 / 9.);
                    let end = path((j + 1) as f32 / 9.);
                    let width = side * 0.005;
                    m.quad(
                        p - width,
                        p + width,
                        end + width,
                        end - width,
                        rgb(0x645031),
                        -4.,
                    );
                }
                for j in 0..52 {
                    let t = (j as f32 + rng.f()) / 52.;
                    let p = path(t);
                    let b = j as f32 * 2.4 + rng.diff() * 0.34;
                    let out = vec3(b.cos(), 0., b.sin());
                    let span = 0.037 + 0.048 * rng.f();
                    let mid = p + out * span - Vec3::Y * 0.051;
                    let end = mid + out * 0.013 - Vec3::Y * (0.072 + rng.f() * 0.048);
                    let width = out.cross(Vec3::Y) * (0.004 + rng.f() * 0.006);
                    let color = rgb(hue) * (0.57 + rng.f() * 0.86) * (1. - t * 0.27);
                    m.tri(p, mid - width, end, color, -4.);
                    m.tri(p, end, mid + width, color * 0.78, -4.);
                }
            }
        }
    }
    m
}
fn flower(m: &mut Mesh, p: Vec3, rng: &mut Rng, kind: usize) {
    let h = 0.098 + rng.f() * 0.216;
    let top = p + vec3(rng.diff() * 0.089, h, rng.diff() * 0.076);
    let mid = p.lerp(top, 0.57) + vec3(0.014, 0.0, -0.013);
    let col = [0xfff0cc, 0xdb9441, 0xc098d2, 0xa273b1][kind];
    let start = m.0.len();
    m.tube(p, mid, 0.0032, 0.0023, 0x566229, -18.);
    m.tube(mid, top, 0.0023, 0.0013, 0x738339, -18.);
    for j in 0..4 {
        let b = j as f32 * 2.4;
        let d = vec3(b.cos(), 0., b.sin());
        let a = p.lerp(mid, 0.26 + j as f32 * 0.23);
        let w = d.cross(Vec3::Y) * 0.012;
        let tip = a + d * 0.073 + Vec3::Y * 0.042;
        m.tri(
            a,
            a + d * 0.041 + w + Vec3::Y * 0.038,
            tip,
            rgb(0x616d32),
            -18.,
        );
        m.tri(
            a,
            tip,
            a + d * 0.041 - w + Vec3::Y * 0.038,
            rgb(0x425423),
            -18.,
        );
    }
    let axis = vec3(rng.diff() * 0.55, 1., rng.diff() * 0.55).normalize();
    let u = axis.cross(Vec3::Z).normalize();
    let v = axis.cross(u);
    let count = if kind == 0 { 14 } else { 7 };
    let span = 0.021 + rng.f() * 0.019;
    for j in 0..count {
        let a = j as f32 * TAU / count as f32;
        let d = u * a.cos() + v * a.sin();
        let w = axis.cross(d) * span * (if kind == 0 { 0.166 } else { 0.342 });
        let tint = rgb(col) * (0.78 + rng.f() * 0.39);
        let tilt = 0.32 + rng.diff() * 0.33;
        let len = span * (1. + rng.diff() * 0.17);
        let petal = |a: f32, b: f32| {
            let f = (a * 3.14159).sin().max(0.);
            let width = (0.023 + f.powf(0.43)) * (0.54 + a * 0.79);
            top + d * (0.004 + len * a)
                + w * width * b
                + axis
                    * len
                    * (a * tilt - 0.18 * f + 0.126 * b * b * width + 0.068 * (a * 6.).sin())
        };
        for l in 0..5 {
            let t = l as f32 * 0.2;
            for b in [-1., 1.] {
                let begin = m.0.len();
                m.quad(
                    petal(t, 0.),
                    petal(t, b),
                    petal(t + 0.2, b),
                    petal(t + 0.2, 0.),
                    tint,
                    -19.,
                );
                for (v, (along, side)) in m.0[begin..].iter_mut().zip([
                    (t, 0.),
                    (t, b),
                    (t + 0.2, b),
                    (t, 0.),
                    (t + 0.2, b),
                    (t + 0.2, 0.),
                ]) {
                    v.uv = vec2(side, along);
                    v.tint *=
                        vec3(1., 0.51 + along * 0.53, 0.36 + along * 0.77) * (0.67 + 0.53 * along);
                    v.normal = (axis + d * (0.18 - along * tilt) + axis.cross(d) * side * 0.37)
                        .normalize();
                }
            }
        }
    }
    m.oval(
        top + axis * 0.003,
        vec3(0.008, 0.006, 0.008),
        0xb1660f,
        -18.,
        8,
    );
    for j in 0..12 {
        let a = j as f32 * 2.39996;
        let r = 0.007 * (j as f32 / 12.).sqrt();
        let o = top + axis * (0.009 - r * 0.31) + (u * a.cos() + v * a.sin()) * r;
        m.oval(o, Vec3::splat(0.0018), 0xe5a02b, -18., 4);
    }
    for v in &mut m.0[start..] {
        if v.mat == -18. {
            v.uv.y = ((v.pos.y - p.y) / h).clamp(0., 1.);
        }
    }
}
pub(super) fn drifts(m: &mut Mesh) {
    let mut rng = Rng(61024);
    for i in 0..82 {
        let side = if i % 2 == 0 { 1. } else { -1. };
        let z = rng.diff() * 10.;
        let x = bank(z) + 3. + side * (4.83 + rng.f() * 1.78);
        let (x, z) = match i {
            0 => (-2.27, 5.21),
            1 => (-2.8, 5.42),
            2 => (-2.57, 5.14),
            _ => (x, z),
        };
        if (z - 2.5).abs() < 1.66 {
            continue;
        }
        for _ in 0..8 {
            let x = x + rng.diff() * 0.31;
            let z = z + rng.diff() * 0.23;
            let p = vec3(x, shore::surface(x, z) - 0.009, z);
            flower(m, p, &mut rng, i % 4);
        }
    }
}
