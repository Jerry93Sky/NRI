use crate::world::{Climate, Weather};
use glam::*;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Serialize, Deserialize)]
pub struct Sky {
    pub season: usize,
    pub weights: Vec4,
    pub hour: f32,
    pub running: bool,
    pub clock: bool,
    pub snow: f32,
    pub storm: bool,
    pub phase: f32,
}
impl Default for Sky {
    fn default() -> Self {
        Self {
            season: 2,
            weights: Vec4::Z,
            hour: 17.65,
            running: false,
            clock: false,
            snow: 0.,
            storm: false,
            phase: 0.,
        }
    }
}
impl Sky {
    pub const NAMES: [&'static str; 4] = ["Весна", "Лето", "Осень", "Зима"];
    pub fn valid(self) -> bool {
        (!self.running || self.clock)
            && self.season < 4
            && self.weights.is_finite()
            && self.weights.min_element() >= 0.
            && (self.weights.element_sum() - 1.).abs() < 0.001
            && (0.0..24.).contains(&self.hour)
            && (0.0..=1.).contains(&self.snow)
            && (0.0..10.).contains(&self.phase)
    }
    pub fn next(&mut self, c: &mut Climate) {
        self.season = (self.season + 1) % 4;
        if self.season == 3 {
            self.storm = false;
            self.snow = self.snow.max(0.74);
            c.mode = Weather::Rain;
            c.rain = c.rain.max(0.68);
            c.water = 0.;
        } else if self.season == 0 {
            self.storm = false;
            c.mode = Weather::Clearing;
        }
    }
    pub fn thunder(&mut self, c: &mut Climate) {
        self.storm = !self.storm;
        self.phase = 0.;
        c.mode = if self.storm {
            Weather::Rain
        } else {
            Weather::Clearing
        };
    }
    pub fn flash(self) -> f32 {
        if !self.storm {
            return 0.;
        }
        let t = self.phase - 2.;
        if t < 0. {
            0.
        } else {
            (-t * 4.4).exp()
        }
    }
    pub fn cold(self) -> f32 {
        if self.storm {
            0.
        } else if self.season == 3 {
            1.
        } else {
            self.weights.w
        }
    }
    pub fn elevation(self) -> f32 {
        let angle = (self.hour - 6.) * std::f32::consts::TAU / 24.;
        angle.sin() * 0.94 + 0.16 * self.weights.y - 0.16 * self.weights.w
    }
    pub fn direction(self) -> Vec3 {
        let angle = (self.hour - 6.) * std::f32::consts::TAU / 24.;
        vec3(angle.cos() * 0.77, self.elevation().abs() + 0.274, -0.58).normalize()
    }
    pub fn darkness(self) -> f32 {
        ((0.31 - self.elevation()) / 0.34).clamp(0., 1.)
    }
    // One simulated day every 144 seconds. Return true at the delayed thunder cue.
    pub fn tick(&mut self, dt: f32, c: &mut Climate) -> bool {
        if self.running {
            self.hour = (self.hour + dt / 6.).rem_euclid(24.);
        }
        self.weights = self
            .weights
            .lerp(Vec4::AXES[self.season], 1. - (-dt * 1.1).exp());
        let cold = self.cold();
        let snowfall = if cold > 0.001 && c.rain > 0.001 {
            cold
        } else {
            0.
        };
        let before = c.water;
        c.step(dt);
        let thaw = self.snow.min(dt * (1. - cold) * (0.082 + 0.1 * c.rain));
        self.snow = (self.snow + dt * snowfall * c.rain * 0.112 - thaw).clamp(0., 1.);
        c.water =
            (c.water * (1. - cold) + cold * (before - dt * 0.24).max(0.) + thaw * 0.91).min(1.);
        if thaw > 0. && self.snow > 0.001 && c.mode == Weather::Clear {
            c.mode = Weather::Clearing;
        }
        let cue = self.storm && self.phase < 3.36 && self.phase + dt >= 3.36;
        if self.storm {
            self.phase = (self.phase + dt) % 10.;
        }
        cue
    }
}
#[cfg(windows)]
pub fn play() {
    use std::sync::OnceLock;
    #[link(name = "winmm")]
    extern "system" {
        fn PlaySoundW(data: *const u8, module: usize, flags: u32) -> i32;
    }
    static AUDIO: OnceLock<Vec<u8>> = OnceLock::new();
    let wav = AUDIO.get_or_init(rumble);
    // SND_MEMORY | SND_ASYNC | SND_NODEFAULT. Storage outlives asynchronous playback.
    unsafe {
        PlaySoundW(wav.as_ptr(), 0, 7);
    }
}
#[cfg(not(windows))]
pub fn play() {}
pub fn rumble() -> Vec<u8> {
    let rate = 22050u32;
    let size = rate * 8;
    let mut wav = b"RIFF".to_vec();
    wav.extend((size + 36).to_le_bytes());
    wav.extend(b"WAVEfmt ");
    for x in [16, 65537, rate, rate * 2, 1048578] {
        wav.extend(x.to_le_bytes());
    }
    wav.extend(b"data");
    wav.extend(size.to_le_bytes());
    let mut seed = 72355u32;
    let mut bass = 0.;
    let mut mid = 0.;
    for i in 0..size / 2 {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let noise = seed as f32 / 2147483648. - 1.;
        bass += (noise - bass) * 0.021;
        mid += (noise - mid) * 0.091;
        let t = i as f32 / rate as f32;
        let envelope = (t * 50.).min(1.)
            * (-t * 1.23).exp()
            * (1. + 0.32 * (t * 14.).sin())
            * (4. - t).min(1.);
        let sample = (bass * 2.7 + mid * 0.48 + noise * 0.24 * (-t * 9.).exp()) * envelope;
        wav.extend(((sample.clamp(-1., 1.) * 15200.) as i16).to_le_bytes());
    }
    wav
}
