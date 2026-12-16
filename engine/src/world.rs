use crate::land::{bank, height};
use glam::*;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
pub const LAMP: usize = 11;
pub const TOOLS: [usize; 9] = [8, 9, 10, LAMP, 5, 15, 16, 17, 18];
const SCALES: [f32; 9] = [0.715, 0.725, 0.85, 1., 0.62, 0.5, 0.5, 0.5, 0.5];
#[derive(Clone, Copy, Serialize, Deserialize)]
pub struct Item {
    pub id: usize,
    pub p: Vec3,
    pub scale: f32,
    pub angle: f32,
    pub flag: f32,
    pub brightness: f32,
}
fn item(id: usize, x: f32, z: f32, scale: f32, angle: f32) -> Item {
    Item {
        id,
        p: vec3(x, height(x, z), z),
        scale,
        angle,
        flag: 0.,
        brightness: 1.,
    }
}
#[derive(Clone, Copy, PartialEq, Debug, Default, Serialize, Deserialize)]
pub enum Weather {
    #[default]
    Clear,
    Cloud,
    Rain,
    Clearing,
}
#[derive(Clone, Copy, Default, Serialize, Deserialize)]
pub struct Climate {
    pub mode: Weather,
    pub rain: f32,
    pub water: f32,
    pub cloud: f32,
}
impl Climate {
    pub fn cycle(&mut self) {
        use Weather::*;
        self.mode = match self.mode {
            Clear => Cloud,
            Cloud => Rain,
            Rain => Clearing,
            Clearing => Clear,
        };
    }
    pub fn step(&mut self, dt: f32) {
        use Weather::*;
        let rain = if self.mode == Rain { 1. } else { 0. };
        let cloud = match self.mode {
            Rain => 1.,
            Cloud => 0.8,
            Clearing => 0.27,
            Clear => 0.,
        };
        self.cloud += (cloud - self.cloud) * (dt * 0.94).min(1.);
        self.rain += (rain - self.rain) * (dt * 1.72).min(1.);
        let dry = match self.mode {
            Cloud => 0.014,
            Clear => 0.106,
            _ => 0.032,
        };
        self.water = (self.water + dt * (self.rain * 0.128 - dry * (1. - self.rain))).clamp(0., 1.);
        if self.mode == Clearing && self.water == 0. && self.rain < 0.01 {
            self.mode = Clear;
        }
    }
    pub fn valid(&self) -> bool {
        [self.rain, self.cloud, self.water]
            .into_iter()
            .all(|v| (0.0..=1.0).contains(&v))
    }
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Save {
    pub heroes: [Vec2; 2],
    pub active: usize,
    #[serde(default)]
    pub day: bool,
    pub night: bool,
    pub stone: bool,
    #[serde(default)]
    pub climate: Climate,
    #[serde(default)]
    pub sky: crate::sky::Sky,
    pub props: Vec<Item>,
}
pub struct World {
    pub save: Save,
    pub time: f32,
    pub cue: bool,
    pub dark: f32,
    pub yaw: f32,
    pub pitch: f32,
    pub focus: Vec3,
    pub zoom: f32,
    pub aspect: f32,
    pub cursor: Vec2,
    pub show: bool,
    pub tool: Option<usize>,
    pub turn: f32,
    pub msg: String,
    pub until: f32,
    pub yaw_hero: [f32; 2],
    pub follow: bool,
    pub scenery: Vec<Item>,
    pub goal: Option<Vec2>,
    pub walking: bool,
    pub ortho: bool,
}
fn props() -> Vec<Item> {
    let mut out = vec![
        item(0, 0., 0., 1., 0.),
        item(14, 0., 0., 1., 0.),
        item(1, 0., 0., 1., 0.),
    ];
    for (id, x, z, s, a) in [
        (2, -12.4, -4.2, 0.53, 0.42),
        (3, -5.7, -10.2, 0.56, -0.11),
        (4, 10., -6., 0.56, -0.14),
        (2, 13.8, -1.2, 0.52, -1.4),
        (2, 13.2, 7.9, 0.51, -1.9),
        (5, 8.03, -1.19, 0.62, 0.18),
        (6, 10.48, -0.97, 0.61, -0.42),
        (7, 11.02, 4.79, 0.58, -1.49),
    ] {
        out.push(item(id, x, z, s, a))
    }
    for (x, z) in [
        (0., 0.61),
        (-1.14, 4.57),
        (6.7, 0.65),
        (6.75, 4.52),
        (-8.8, 0.33),
        (-2.1, 0.37),
        (7.98, -1.7),
        (9.67, 4.79),
        (-10., -2.),
        (-4., -7.),
        (8.76, -3.69),
    ] {
        out.push(item(LAMP, x, z, 1., 0.));
    }
    for (x, z) in [
        (-8.2, 0.28),
        (-7.73, 0.34),
        (-8., 0.78),
        (6.13, 0.32),
        (9.64, 0.031),
        (11.64, 3.54),
    ] {
        out.push(item(8, x, z, 0.64, 0.))
    }
    for (j, (x, z)) in [
        (-10., 0.21),
        (-12., 2.),
        (-13., -8.),
        (-8.99, -7.2),
        (-2.36, -7.46),
        (-8.9, 6.96),
        (-11., 5.8),
        (-13., 7.),
        (-6.64, 10.24),
        (6.18, -4.62),
        (6.423, -7.3),
        (11.657, 1.719),
        (12.48, -3.47),
        (10.31, 7.14),
        (5.96, 9.33),
        (4.87, 11.94),
        (-5.71, 12.36),
    ]
    .into_iter()
    .enumerate()
    {
        if z > 6. && x > 2. {
            continue;
        }
        let mut t = item(10, x, z, 0.73 + (j % 5) as f32 * 0.094, j as f32 * 1.72);
        t.brightness = 0.64 + (j % 4) as f32 * 0.18;
        out.push(t)
    }
    out.push(item(20, -0.06, -2.43, 0.93, 0.34));
    for i in 0..84 {
        let a = i as f32 * 2.4;
        let r = 15.5 + (i % 6) as f32 * 1.16;
        let x = a.sin() * r;
        let z = a.cos() * r;
        if z > 7. && x > 1. {
            continue;
        }
        if (x - bank(z) - 3.).abs() > 3. {
            out.push(item(10, x, z, 1. + (i % 4) as f32 * 0.183, a));
        }
    }
    for t in &mut out {
        if t.id != 0 && t.id != 14 {
            t.p.x += if t.p.x < 3. {
                -2.5
            } else if t.p.x >= 7.5 {
                4.9
            } else {
                2.5
            };
            t.p.y = if t.id == 1 { 0. } else { height(t.p.x, t.p.z) };
        }
    }
    out
}
fn radius(id: usize) -> f32 {
    match id {
        8 | 9 => 0.247,
        10 | 20 => 0.38,
        LAMP => 0.14,
        5..=7 => 1.39,
        15..=18 => 0.49,
        _ => 0.,
    }
}
fn free(p: Vec2, r: f32, items: impl Iterator<Item = Item>) -> bool {
    let x = p.x;
    let z = p.y;
    if !p.is_finite() || x.abs() > 18.3 - r || z.abs() > 18.3 - r {
        return false;
    }
    let river = (x - bank(z) - 3.).abs();
    if river < 4.54 + r && (z - 2.5).abs() > 1.07 - r {
        return false;
    }
    if (x - 3.).abs() < 4.95 + r && ((z - 2.5).abs() - 1.072).abs() < r + 0.06 {
        return false;
    }
    if x > -11.55 - r && x < -4.45 + r && z > -6.07 - r && z < 0.025 + r
        || p.distance(vec2(13.4, 2.5)) < 0.84 + r
    {
        return false;
    }
    for t in items {
        let d = p - t.p.xz();
        let local = (Mat2::from_angle(t.angle) * d).abs();
        if t.id == 17 && r < 0.2 && local.x < 0.244 - r * 0.69 {
            continue;
        }
        let b = match t.id {
            15..=18 => vec2(0.497, 0.106),
            2 => vec2(1.71, 1.43),
            3 => vec2(1.99, 2.65),
            4 => vec2(2.94, 2.24),
            5..=7 => vec2(1., 0.79),
            _ => {
                if radius(t.id) > 0. && d.length() < radius(t.id) + r {
                    return false;
                }
                continue;
            }
        };
        if local.cmplt(b + Vec2::splat(r)).all() {
            return false;
        }
    }
    true
}
impl World {
    pub fn new() -> Self {
        Self {
            save: Save {
                heroes: [vec2(-3.88, 2.23), vec2(-2.73, 2.82)],
                active: 0,
                props: vec![],
                night: false,
                day: false,
                stone: false,
                climate: Climate::default(),
                sky: Default::default(),
            },
            time: 0.,
            cue: false,
            dark: 0.665,
            yaw: 0.636,
            pitch: 0.523,
            zoom: 17.35,
            focus: vec3(2.62, 0.33, 2.88),
            aspect: 1.6,
            cursor: Vec2::ZERO,
            show: true,
            tool: None,
            turn: 0.,
            msg: String::new(),
            until: 0.,
            yaw_hero: [1.2, -0.69],
            follow: false,
            scenery: props(),
            goal: None,
            walking: false,
            ortho: true,
        }
    }
    pub fn camera(&self) -> (Mat4, Vec3) {
        let dir = vec3(
            self.yaw.sin() * self.pitch.cos(),
            self.pitch.sin(),
            self.yaw.cos() * self.pitch.cos(),
        );
        let eye = self.focus + dir * if self.ortho { 35. } else { self.zoom };
        if self.ortho {
            let x = self.zoom * 0.5;
            let y = x / self.aspect;
            return (
                Mat4::orthographic_rh(x, -x, -y, y, 0.1, 95.)
                    * Mat4::look_at_rh(eye, self.focus, Vec3::Y),
                eye,
            );
        }
        (
            Mat4::perspective_rh(0.83, self.aspect, 0.085, 99.)
                * Mat4::look_at_rh(eye, self.focus, Vec3::Y),
            eye,
        )
    }
    pub fn hit(&self) -> Vec2 {
        let (vp, mut eye) = self.camera();
        if self.ortho {
            eye = vp.inverse().project_point3(self.cursor.extend(0.));
        }
        let d = vp.inverse().project_point3(self.cursor.extend(0.92)) - eye;
        if d.y >= -0.00001 {
            return Vec2::splat(100.);
        }
        let mut point = eye - d * (eye.y / d.y);
        for _ in 0..5 {
            point = eye + d * ((height(point.x, point.z) - eye.y) / d.y);
        }
        point.xz()
    }
    fn preview(&self) -> Option<Item> {
        let k = self.tool?;
        let p = (self.hit() * 4.).round() / 4.;
        if p.abs().max_element() > 16. {
            return None;
        }
        let mut t = item(TOOLS[k], p.x, p.y, SCALES[k], self.turn);
        t.flag = if self.allowed(p, k, &self.save)
            && self
                .save
                .heroes
                .iter()
                .all(|h| free(*h, 0.19, std::iter::once(t)))
        {
            1.
        } else {
            2.
        };
        Some(t)
    }
    fn allowed(&self, p: Vec2, k: usize, s: &Save) -> bool {
        let r = radius(TOOLS[k]);
        s.props.len() < 96
            && (TOOLS[k] != 5 || s.props.iter().filter(|o| o.id == 5).count() < 8)
            && free(p, r, self.scenery.iter().chain(&s.props).copied())
            && (p.x - bank(p.y) - 3.).abs() > 4.5 + r
    }
    pub fn instances(&self) -> Vec<Item> {
        let mut list = self.scenery.clone();
        list.push(item(22, 0., 0., 1., 0.));
        if self.save.stone {
            list[1].id = 19;
        }
        list.extend(&self.save.props);
        if self.show {
            let p = self.save.heroes[self.save.active];
            list.push(item(21, p.x, p.y, 1., 0.));
        }
        for j in 0..2 {
            let p = self.save.heroes[j];
            let mut hero = item(12 + j, p.x, p.y, 1., self.yaw_hero[j]);
            if j == self.save.active && self.walking {
                hero.flag = -1.;
            }
            list.push(hero)
        }
        if let Some(t) = self.preview() {
            list.push(t)
        }
        list
    }
    pub fn say(&mut self, s: &str) {
        self.msg = s.into();
        self.until = self.time + 2.25
    }
    pub fn place(&mut self) {
        if self.tool.is_none() {
            self.goal = Some(self.hit());
            return;
        }
        if let Some(mut item) = self.preview() {
            if item.flag == 1. {
                item.flag = 0.;
                self.save.props.push(item);
                return;
            }
        }
        self.say("Здесь нет места")
    }
    pub fn remove(&mut self) {
        let p = self.hit();
        if let Some(i) = self
            .save
            .props
            .iter()
            .rposition(|t| t.p.xz().distance(p) < radius(t.id) + 0.293)
        {
            self.save.props.remove(i);
        } else {
            self.say("Укажите добавленный объект у основания")
        }
    }
    pub fn step(&mut self, dt: f32, input: Vec2, pan: bool) {
        self.walking = false;
        self.time += dt;
        self.cue = self.save.sky.tick(dt, &mut self.save.climate);
        self.dark += ((if self.save.sky.clock {
            self.save.sky.darkness()
        } else if self.save.night {
            1.
        } else if self.save.day {
            0.
        } else {
            0.665
        }) - self.dark)
            * (dt * 4.).min(1.);
        let j = self.save.active;
        let a = self.save.heroes[j];
        let input = vec2(if self.ortho { -input.x } else { input.x }, input.y);
        let mut dir = Mat2::from_angle(-self.yaw) * input.normalize_or_zero();
        if pan && dir != Vec2::ZERO {
            self.follow = false;
            self.focus += vec3(dir.x, 0., dir.y) * dt * self.zoom * 0.48;
            self.focus = self.focus.clamp(vec3(-14., 0., -14.), vec3(14., 5., 14.));
            return;
        }
        if dir != Vec2::ZERO {
            self.goal = None
        }
        if let Some(goal) = self.goal {
            if a.distance(goal) < 0.093 {
                self.goal = None
            } else {
                dir = (goal - a).normalize_or_zero()
            }
        }
        if dir != Vec2::ZERO {
            self.yaw_hero[j] = dir.x.atan2(dir.y);
            let delta = dir * dt * 2.74;
            let mut next = a;
            for d in [vec2(delta.x, 0.), vec2(0., delta.y)] {
                let q = next + d;
                if q.distance(self.save.heroes[1 - j]) > 0.425
                    && free(
                        q,
                        0.19,
                        self.scenery.iter().chain(&self.save.props).copied(),
                    )
                {
                    next = q
                }
            }
            if next == a {
                self.goal = None;
                self.say("Проход закрыт")
            } else {
                self.walking = true;
                self.save.heroes[j] = next
            }
        }
        if self.follow {
            let p = self.save.heroes[j];
            self.focus = self
                .focus
                .lerp(vec3(p.x, height(p.x, p.y) + 0.633, p.y), (dt * 8.).min(1.))
        }
    }
    pub fn slot(&mut self, load: bool) -> Result<(), Box<dyn std::error::Error>> {
        let dir = PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("LOCALAPPDATA")?)
            .join("EverdoorEngine/Prototype05");
        self.slot_in(load, &dir)
    }
    fn slot_in(
        &mut self,
        load: bool,
        dir: &std::path::Path,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let path = dir.join("ford.json");
        if load {
            let mut s: Save = serde_json::from_slice(&std::fs::read(path)?)?;
            if !s.sky.valid()
                || !s.climate.valid()
                || (s.day && s.night)
                || s.active > 1
                || s.heroes[0].distance(s.heroes[1]) < 0.42
                || !s
                    .heroes
                    .iter()
                    .all(|p| free(*p, 0.19, self.scenery.iter().copied()))
            {
                return Err("hero".into());
            }
            for t in std::mem::take(&mut s.props) {
                let k = TOOLS.iter().position(|v| *v == t.id).ok_or("kind")?;
                if !self.allowed(t.p.xz(), k, &s)
                    || !t.angle.is_finite()
                    || t.flag != 0.
                    || !t.p.y.is_finite()
                    || (t.p.y - height(t.p.x, t.p.z)).abs() > 0.0001
                    || t.brightness != 1.
                    || t.scale != SCALES[k]
                {
                    return Err("prop".into());
                }
                s.props.push(t);
            }
            if !s
                .heroes
                .iter()
                .all(|p| free(*p, 0.19, s.props.iter().copied()))
            {
                return Err("blocked hero".into());
            }
            self.save = s;
            self.goal = None;
            self.tool = None;
            self.follow = true;
            self.say("Сцена загружена");
        } else {
            std::fs::create_dir_all(dir)?;
            let tmp = dir.join(format!("ford-{}.tmp", std::process::id()));
            std::fs::write(&tmp, serde_json::to_vec_pretty(&self.save)?)?;
            std::fs::rename(tmp, path)?;
            self.say("Сцена сохранена");
        }
        Ok(())
    }
}
#[cfg(test)]
#[path = "checks.rs"]
mod checks;
