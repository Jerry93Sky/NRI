use super::*;
fn aim(w: &mut World, p: Vec2) {
    let world = vec3(p.x, height(p.x, p.y), p.y);
    w.cursor = w.camera().0.project_point3(world).xy();
}
#[test]
fn rain_drains_gradually() {
    let mut c = Climate::default();
    c.cycle();
    assert_eq!(c.mode, Weather::Cloud);
    for _ in 0..180 {
        c.step(1. / 60.);
    }
    assert_eq!(c.water, 0.);
    c.cycle();
    for _ in 0..300 {
        c.step(1. / 60.);
    }
    assert!(c.water > 0.4 && c.water < 0.7);
    for _ in 0..900 {
        c.step(1. / 60.);
    }
    assert_eq!(c.water, 1.);
    c.cycle();
    for _ in 0..300 {
        c.step(1. / 60.);
    }
    assert!(c.rain < 0.01 && c.water > 0.65 && c.water < 1.);
    for _ in 0..2400 {
        c.step(1. / 60.);
    }
    assert_eq!(c.water, 0.);
    assert_eq!(c.mode, Weather::Clear);
}
#[test]
fn weather_at_different_frame_rates() {
    let run = |fps: usize| {
        let mut c = Climate {
            mode: Weather::Rain,
            ..Default::default()
        };
        for _ in 0..5 * fps {
            c.step(1. / fps as f32);
        }
        c.water
    };
    assert!((run(24) - run(120)).abs() < 0.01);
}
#[test]
fn both_crossings_and_river_limit() {
    for stone in [false, true] {
        let mut w = World::new();
        w.save.stone = stone;
        w.goal = Some(vec2(8.7, 2.32));
        for _ in 0..320 {
            w.step(1. / 60., Vec2::ZERO, false);
        }
        assert!(w.save.heroes[0].x > 8.5);
        assert_eq!(w.instances()[1].id, if stone { 19 } else { 14 });
        assert!(!free(vec2(3., 4.6), 0.19, w.scenery.iter().copied()));
    }
}
#[test]
fn picking_at_both_projections() {
    let mut w = World::new();
    for ortho in [false, true] {
        w.ortho = ortho;
        for p in [
            vec2(3., 2.5),
            vec2(-3.25, 4.92),
            vec2(8.22, 5.9),
            vec2(-6., 2.),
        ] {
            aim(&mut w, p);
            assert!(w.hit().distance(p) < 0.012, "{p:?} {:?}", w.hit());
        }
    }
}
#[test]
fn all_tools_place_reject_overlap_and_remove() {
    let mut w = World::new();
    w.turn = 0.785;
    for k in 0..TOOLS.len() {
        w.tool = Some(k);
        aim(&mut w, vec2(3., 2.5));
        w.place();
        assert!(w.save.props.is_empty());
        aim(&mut w, vec2(-7., 6.));
        w.place();
        assert_eq!(w.save.props.len(), 1, "tool {k}");
        w.place();
        assert_eq!(w.save.props.len(), 1);
        w.remove();
        assert!(w.save.props.is_empty());
    }
}
#[test]
fn save_reload_and_corruption() {
    let mut w = World::new();
    let dir = std::env::temp_dir().join(format!(
        "everdoor-check-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir(&dir).unwrap();
    w.save.climate = Climate {
        mode: Weather::Clearing,
        water: 0.7,
        cloud: 0.51,
        rain: 0.15,
    };
    w.save.stone = true;
    w.save.night = true;
    w.save.active = 1;
    w.tool = Some(0);
    aim(&mut w, vec2(-7., 6.));
    w.place();
    w.slot_in(false, &dir).unwrap();
    w.slot_in(false, &dir).unwrap();
    let mut other = World::new();
    other.slot_in(true, &dir).unwrap();
    assert_eq!(other.save.props.len(), 1);
    assert!(other.save.night && other.save.stone && other.save.active == 1);
    assert_eq!(other.save.climate.water, 0.7);
    let path = dir.join("ford.json");
    for invalid in [b"bad json".to_vec(), {
        w.save.climate.water = 3.;
        serde_json::to_vec(&w.save).unwrap()
    }] {
        std::fs::write(&path, invalid).unwrap();
        assert!(other.slot_in(true, &dir).is_err());
        assert_eq!(other.save.climate.water, 0.7);
    }
    std::fs::remove_file(path).unwrap();
    std::fs::remove_dir(dir).unwrap();
}
#[test]
fn day_night_pan_and_follow() {
    let mut w = World::new();
    let h = w.save.heroes;
    let center = w.focus;
    w.save.day = true;
    for _ in 0..120 {
        w.step(1. / 60., Vec2::X, true);
    }
    assert_ne!(w.focus, center);
    assert_eq!(w.save.heroes, h);
    assert!(w.dark < 0.01);
    w.save.day = false;
    w.save.night = true;
    w.follow = true;
    for _ in 0..120 {
        w.step(1. / 60., Vec2::ZERO, false);
    }
    assert!(w.dark > 0.99 && w.focus.xz().distance(h[0]) < 0.01);
}
#[test]
fn meshes_are_finite_and_bank_joins_meadow() {
    for m in [
        crate::land::shore::banks(),
        crate::land::ford(),
        crate::land::crossing(false),
        crate::land::crossing(true),
    ] {
        assert!(!m.0.is_empty());
        assert_eq!(m.0.len() % 3, 0);
        assert!(m
            .0
            .iter()
            .all(|v| v.normal.is_finite() && v.pos.is_finite() && v.tint.is_finite()));
    }
    for z in -60..60 {
        let z = z as f32 * 0.25;
        for s in [-1., 1.] {
            let x = bank(z) + 3. + s * 4.5;
            assert!(
                (crate::land::shore::surface(x, z) - crate::land::shore::surface(x - s * 0.001, z))
                    .abs()
                    < 0.02
            );
        }
    }
}
#[test]
fn season_cycle_snow_and_thaw() {
    use crate::sky::Sky;
    let mut s = Sky::default();
    let mut c = Climate::default();
    s.next(&mut c);
    for _ in 0..960 {
        s.tick(1. / 60., &mut c);
    }
    assert_eq!(s.season, 3);
    assert!(s.snow > 0.99 && c.water < 0.01);
    s.next(&mut c);
    for _ in 0..300 {
        s.tick(1. / 60., &mut c);
    }
    assert!(
        s.snow > 0. && s.snow < 0.95 && c.water > 0.01,
        "snow {} water {}",
        s.snow,
        c.water
    );
    for _ in 0..1300 {
        s.tick(1. / 60., &mut c);
    }
    assert_eq!(s.snow, 0.);
    for expected in [1, 2] {
        s.next(&mut c);
        assert_eq!(s.season, expected);
    }
}
#[test]
fn daylight_loop_and_pause() {
    let mut w = World::new();
    w.save.sky.clock = true;
    w.save.sky.running = true;
    let mut min = 1f32;
    let mut max = 0f32;
    for _ in 0..8640 {
        w.step(1. / 60., Vec2::ZERO, false);
        let s = w.save.sky;
        assert!(s.valid() && s.direction().is_normalized());
        min = min.min(w.dark);
        max = max.max(w.dark);
    }
    assert!(min < 0.02 && max > 0.98);
    let hour = w.save.sky.hour;
    assert!((hour - 17.65).abs() < 0.012);
    w.save.sky.running = false;
    w.step(0.03, Vec2::ZERO, false);
    assert_eq!(hour, w.save.sky.hour);
}
#[test]
fn lightning_then_single_delayed_thunder() {
    let mut s = crate::sky::Sky::default();
    let mut c = Climate::default();
    s.thunder(&mut c);
    let mut cues = vec![];
    let mut first = None;
    for frame in 1..590 {
        if s.tick(1. / 60., &mut c) {
            cues.push(frame);
        }
        if s.flash() > 0.5 && first.is_none() {
            first = Some(frame);
        }
    }
    assert_eq!(cues.len(), 1);
    assert!((79..=83).contains(&(cues[0] - first.unwrap())));
    s.thunder(&mut c);
    assert_eq!(s.flash(), 0.);
    let wav = crate::sky::rumble();
    assert_eq!(&wav[..4], b"RIFF");
    assert_eq!(wav.len(), 44 + 22050 * 8);
}
#[test]
fn saved_environment_round_trip_and_bounds() {
    let mut w = World::new();
    w.save.sky.next(&mut w.save.climate);
    for _ in 0..360 {
        w.step(1. / 60., Vec2::ZERO, false);
    }
    let mut s: Save = serde_json::from_slice(&serde_json::to_vec(&w.save).unwrap()).unwrap();
    assert!(s.sky.valid());
    assert_eq!(s.sky.snow, w.save.sky.snow);
    s.sky.season = 4;
    assert!(!s.sky.valid());
    s.sky.season = 0;
    s.sky.hour = 24.;
    assert!(!s.sky.valid());
    s.sky.hour = 12.;
    s.sky.weights = Vec4::ONE;
    assert!(!s.sky.valid());
}
#[test]
fn winter_arrives_on_the_first_frame() {
    let mut w = World::new();
    w.save.sky.next(&mut w.save.climate);
    w.step(1. / 120., Vec2::ZERO, false);
    assert!(w.save.sky.snow >= 0.74 && w.save.sky.cold() * w.save.climate.rain >= 0.68);
    assert_eq!(w.save.climate.water, 0.);
    for _ in 0..4 {
        w.save.climate.cycle();
    }
    for _ in 0..600 {
        w.step(0.02, Vec2::ZERO, false);
    }
    assert!(w.save.sky.snow >= 0.74);
}
#[test]
fn plants_have_finite_frames_and_petals() {
    for tree in [crate::land::tree(true), crate::land::tree(false)] {
        assert!(tree
            .0
            .iter()
            .all(|v| v.normal.is_finite() && v.uv.is_finite() && v.pos.is_finite()));
        assert!(tree.0.iter().any(|v| v.mat == -12. && v.pos.y < 0.));
    }
    let meadow = crate::land::ford();
    assert!(meadow.0.iter().filter(|v| v.mat == -19.).count() > 5000);
    assert!(meadow.0.len() * std::mem::size_of::<crate::assets::Vertex>() <= 256 * 1024 * 1024);
}
