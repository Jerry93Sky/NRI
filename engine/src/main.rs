#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod actor;
mod assets;
mod gpu;
mod indirect;
mod land;
mod sky;
mod ui;
mod world;
use assets::*;
use glam::*;
use std::{collections::HashSet, path::PathBuf, sync::Arc, time::Instant};
use winit::{
    event::*,
    event_loop::EventLoop,
    keyboard::{KeyCode::*, PhysicalKey},
    window::WindowBuilder,
};
fn main() {
    let args: Vec<_> = std::env::args().collect();
    let shots = args
        .iter()
        .position(|v| v == "--capture")
        .map(|i| PathBuf::from(&args[i + 1]));
    let event_loop = EventLoop::new().unwrap();
    let win = Arc::new(
        WindowBuilder::new()
            .with_title("Everdoor Engine 0.6   /   Ольховый брод")
            .with_visible(false)
            .with_inner_size(winit::dpi::PhysicalSize::new(1728, 1000))
            .with_min_inner_size(winit::dpi::PhysicalSize::new(920, 580))
            .build(&event_loop)
            .unwrap(),
    );
    std::panic::set_hook(Box::new(|info| {
        if let Some(home) = std::env::var_os("LOCALAPPDATA") {
            let p = PathBuf::from(home).join("EverdoorEngine/Prototype06");
            let _ = std::fs::create_dir_all(&p);
            let _ = std::fs::write(p.join("error.log"), info.to_string());
        }
        use std::io::Write;
        let _ = writeln!(std::io::stderr(), "{info}");
    }));
    let mut root = std::env::current_exe().unwrap();
    root.pop();
    root.push("data");
    if !root.exists() {
        root = PathBuf::from("..");
    }
    let mut atlas = Atlas::default();
    atlas.environment(&root.join("prototypes/alder-ford/materials"));
    let mut meshes = vec![
        land::ford(),
        atlas.inn(&root.join("prototypes/alder-ford/inn")),
    ];
    for name in [
        "Cottage",
        "Townhouse",
        "Workshop",
        "Baker",
        "Merchant",
        "Orchard",
        "Cask",
        "Sack",
    ] {
        let dir = if meshes.len() < 5 {
            "docs/design/alder-houses"
        } else {
            "apps/web/public/ford"
        };
        meshes.push(atlas.model(&root.join(dir).join(format!("{name}.glb")), None))
    }
    meshes.extend([
        land::tree(false),
        land::lamp(),
        Mesh::default(),
        Mesh::default(),
        land::crossing(false),
    ]);
    for name in ["KIT Window", "KIT StoneWindow", "KIT Entry", "KIT Bench"] {
        meshes.push(atlas.model(
            &root.join("docs/design/alder-houses/Modules.glb"),
            Some(name),
        ));
    }
    meshes.extend([
        land::crossing(true),
        land::tree(true),
        land::marker(),
        land::shore::banks(),
    ]);
    let mut actors = ["woman", "man"].map(|s| {
        actor::Actor::read(
            &mut atlas,
            &root.join(format!("docs/art/character-reference/r93/models/{s}.glb")),
        )
    });
    for (i, actor) in actors.iter_mut().enumerate() {
        meshes[12 + i] = actor.pose(false, 0.).unwrap();
    }
    let font = fontdue::Font::from_bytes(
        std::fs::read(PathBuf::from(std::env::var_os("WINDIR").unwrap()).join("Fonts/segoeui.ttf"))
            .unwrap(),
        fontdue::FontSettings::default(),
    )
    .unwrap();
    let mut world = world::World::new();
    atlas.maps.push(indirect::bake(&meshes, &world));
    let mut gpu = pollster::block_on(gpu::Gpu::new(win.clone(), atlas, meshes, actors));
    let mut size = win.inner_size();
    world.aspect = size.width as f32 / size.height as f32;
    if let Some(dir) = shots {
        std::fs::create_dir_all(&dir).unwrap();
        if args.iter().any(|a| a == "--storm") {
            world.show = false;
            world.ortho = false;
            world.zoom = 7.3;
            world.pitch = -0.084;
            world.yaw = 0.62;
            world.focus = vec3(3., 1.95, 1.3);
            world.save.sky.thunder(&mut world.save.climate);
            world.save.climate.water = 0.83;
            std::fs::write(dir.join("Thunder.wav"), sky::rumble()).unwrap();
            for frame in 0..192 {
                gpu.draw(
                    &world,
                    None,
                    dir.join(format!("Storm{frame:03}.png")).to_str(),
                );
                world.step(1. / 24., Vec2::ZERO, false);
            }
            return;
        }
        if args.iter().any(|a| a == "--year") {
            world.show = false;
            world.focus = vec3(2.14, 0.47, 2.83);
            world.zoom = 16.45;
            world.yaw = 0.592;
            world.pitch = 0.51;
            for frame in 0..384 {
                if [24, 168, 264, 324].contains(&frame) {
                    world.save.sky.next(&mut world.save.climate);
                }
                world.step(
                    if (168..264).contains(&frame) {
                        0.143
                    } else if (24..168).contains(&frame) {
                        0.094
                    } else {
                        1. / 24.
                    },
                    Vec2::ZERO,
                    false,
                );
                gpu.draw(
                    &world,
                    None,
                    dir.join(format!("Year{frame:03}.png")).to_str(),
                );
            }
            return;
        }
        if args.iter().any(|a| a == "--weather") {
            world.show = false;
            world.ortho = false;
            world.focus = vec3(-6.14, 0.49, 1.52);
            world.zoom = 4.63;
            world.yaw = 0.37;
            world.pitch = 0.242;
            for frame in 0..336 {
                if frame == 12 {
                    world.save.climate.cycle();
                }
                if frame == 48 {
                    world.save.climate.cycle();
                }
                if frame == 240 {
                    world.save.climate.cycle();
                }
                world.step(1. / 24., Vec2::ZERO, false);
                gpu.draw(
                    &world,
                    None,
                    dir.join(format!("Weather{frame:03}.png")).to_str(),
                );
            }
            return;
        }
        if args.iter().any(|a| a == "--river") {
            world.show = false;
            for frame in 0..168 {
                let u = frame as f32 / 167.;
                let blend = u * u * (3. - 2. * u);
                world.time = frame as f32 / 24.;
                world.focus = vec3(2.14, 0.47, 2.83).lerp(vec3(3., -0.56, 3.79), blend);
                world.yaw = 0.592 - 0.426 * blend;
                world.pitch = 0.51 - 0.126 * blend;
                world.zoom = 16.45 - 10.14 * blend;
                let file = dir.join(format!("River{frame:03}.png"));
                gpu.draw(&world, None, file.to_str());
            }
            return;
        }
        for name in [
            "Ford",
            "Stone",
            "Day",
            "Inn",
            "Night",
            "Market",
            "Plan",
            "Dusk",
            "Rapids",
            "Shallows",
            "Bank",
            "Street",
            "Oak",
            "Dry",
            "Cloud",
            "Rain",
            "After",
            "RainFord",
            "Foliage",
            "Spring",
            "Summer",
            "Blossom",
            "Winter",
            "Snow",
            "Sky",
            "Storm",
            "Moon",
            "WinterInn",
            "Canopy",
            "Reedbed",
            "Flowers",
            "Roots",
            "WinterBank",
            "Ridge",
            "Timber",
            "Walk",
            "Build",
        ] {
            use world::{Climate, Weather};
            world.save.climate = match name {
                "Cloud" => Climate {
                    mode: Weather::Cloud,
                    cloud: 0.8,
                    ..Default::default()
                },
                "Rain" | "RainFord" => Climate {
                    mode: Weather::Rain,
                    water: 1.,
                    rain: 1.,
                    cloud: 1.,
                },
                "After" => Climate {
                    mode: Weather::Clearing,
                    water: 0.83,
                    rain: 0.,
                    cloud: 0.27,
                },
                _ => Climate::default(),
            };
            let season = match name {
                "Spring" | "Blossom" => 0,
                "Summer" | "Storm" => 1,
                "Snow" | "Winter" | "WinterInn" | "WinterBank" => 3,
                _ => 2,
            };
            let sky = &mut world.save.sky;
            *sky = sky::Sky {
                season,
                weights: Vec4::AXES[season],
                ..Default::default()
            };
            if season == 3 {
                sky.snow = 0.94;
                if name != "Winter" {
                    world.save.climate = Climate {
                        cloud: 0.76,
                        rain: 0.91,
                        mode: Weather::Rain,
                        water: 0.,
                    };
                }
            }
            if name == "Storm" {
                sky.storm = true;
                sky.phase = 2.026;
                world.save.climate = Climate {
                    cloud: 1.,
                    rain: 1.,
                    water: 1.,
                    mode: Weather::Rain,
                };
            }
            world.show = name == "Build";
            world.save.stone = name == "Stone";
            world.ortho = matches!(
                name,
                "Ford"
                    | "Stone"
                    | "Day"
                    | "Night"
                    | "Plan"
                    | "Dusk"
                    | "RainFord"
                    | "Spring"
                    | "Summer"
                    | "Winter"
                    | "Snow"
            );
            world.save.night = matches!(name, "Night" | "Moon");
            world.save.day = matches!(name, "Day" | "Spring" | "Summer" | "Flowers");
            sky.hour = if world.save.day {
                14.
            } else if world.save.night {
                22.
            } else {
                17.65
            };
            world.dark = if world.save.day {
                0.
            } else if world.save.night {
                1.
            } else {
                0.665
            };
            (world.focus, world.zoom, world.yaw, world.pitch) = match name {
                "Inn" => (vec3(-7.9, 1.87, -1.55), 11.5, 0.45, 0.36),
                "Night" => (vec3(0., 0.8, 1.2), 20., 0.707, 0.56),
                "Market" => (vec3(13.38, 0.8, 0.414), 9.44, -0.68, 0.431),
                "Build" => (vec3(-7.5, 0.612, 2.1), 8.42, 0.19, 0.562),
                "Canopy" => (vec3(-2.39, 1.08, -1.47), 6.32, 1.15, 0.269),
                "Flowers" => (vec3(-2.51, 0.249, 5.25), 1.19, 0.7, 0.354),
                "Roots" => (vec3(-2.55, 0.37, -2.25), 1.87, 0.5, 0.145),
                "WinterBank" => (vec3(-2.51, 0.29, 5.25), 3.29, 1.19, 0.33),
                "Reedbed" => (vec3(-1.3, -0.24, 6.6), 3.66, 1.78, 0.52),
                "Timber" => (vec3(3., 0.29, 2.52), 3.25, 1.19, 0.4),
                "Ridge" => (vec3(-1., 2.15, 1.2), 9.38, 0.83, -0.164),
                "Blossom" => (vec3(-7., 1.58, -1.47), 10.7, 0.58, 0.23),
                "Sky" | "Storm" | "Moon" => (vec3(3., 1.95, 1.3), 7.3, 0.62, -0.084),
                "WinterInn" => (vec3(-7.3, 1.49, -0.91), 8.65, 0.18, 0.185),
                "Dusk" | "Spring" | "Summer" | "Winter" | "Snow" => {
                    (vec3(2.14, 0.47, 2.83), 16.45, 0.592, 0.51)
                }
                "Rapids" => (vec3(3., -0.63, 3.78), 5.81, 0.31, 0.511),
                "Shallows" => (vec3(-0.35, -0.64, 6.6), 4.3, 1.82, 0.51),
                "RainFord" => (vec3(2.14, 0.47, 2.83), 16.45, 0.592, 0.51),
                "Dry" | "Cloud" | "Rain" | "After" => (vec3(-6.14, 0.49, 1.52), 4.63, 0.37, 0.242),
                "Foliage" => (vec3(-2.51, 0.91, -1.58), 4.4, 1.3, 0.22),
                "Bank" => (vec3(-2.81, 1.05, -1.47), 6.12, 1.17, 0.23),
                "Street" => (vec3(-5.63, 0.26, 1.78), 3.29, -0.27, 0.46),
                "Oak" => (vec3(2.94, -0.08, 2.54), 6.45, 0.78, 0.31),
                "Walk" => (vec3(2.96, 0.78, 2.58), 1.92, 0.66, 0.255),
                "Plan" => (Vec3::ZERO, 48., 0., 1.431),
                _ => (world.focus, world.zoom, world.yaw, world.pitch),
            };
            world.walking = name == "Walk";
            world.time = 0.04;
            if world.walking {
                world.save.heroes = [vec2(3.41, 2.56), vec2(2.44, 2.71)];
                world.yaw_hero = [0.94, 1.3];
            }
            if name == "Build" {
                world.tool = Some(5);
                world.cursor = vec2(0., -0.19);
                world.place();
                world.cursor = vec2(-0.219, -0.19);
                world.tool = Some(7);
            }
            let p = ui::paint(&font, size.width as i32, size.height as i32, &world, 0);
            gpu.draw(&world, Some(&p), dir.join(format!("{name}.png")).to_str());
        }
        return;
    }
    // Windowed frame intervals include presentation, simulation and HUD refresh.
    let benchmark = args
        .windows(2)
        .find(|a| a[0] == "--benchmark")
        .map(|a| PathBuf::from(&a[1]));
    let mut samples = String::from("phase,width,height,frame_ms\n");
    let mut index = 0usize;
    win.set_visible(true);
    let mut last = Instant::now();
    let mut metric = last;
    let mut frames = 0;
    let mut fps = 0;
    let mut keys = HashSet::new();
    let mut drag = false;
    let mut cursor = Vec2::ZERO;
    let mut snapshot = false;
    let mut dirty = true;
    let mut message = false;
    event_loop
        .run(move |e, target| {
            if let Event::WindowEvent { event, .. } = e {
                match event {
                    WindowEvent::CloseRequested => target.exit(),
                    WindowEvent::Resized(s) => {
                        size = s;
                        if s.height > 0 && s.width > 0 {
                            gpu.resize(s.width, s.height);
                            world.aspect = s.width as f32 / s.height as f32;
                            dirty = true;
                        }
                    }
                    WindowEvent::Focused(false) => {
                        drag = false;
                        keys.clear();
                    }
                    WindowEvent::KeyboardInput { event, .. } => {
                        if let PhysicalKey::Code(k) = event.physical_key {
                            if event.state.is_pressed() {
                                keys.insert(k);
                                if !event.repeat {
                                    dirty = true;
                                    match k {
                                        Escape => {
                                            world.tool = None;
                                            world.goal = None
                                        }
                                        KeyN => {
                                            world.save.sky.running = false;
                                            world.save.sky.clock = false;
                                            (world.save.night, world.save.day) = (
                                                !world.save.night && !world.save.day,
                                                world.save.night,
                                            );
                                            world.save.sky.hour = if world.save.night {
                                                22.
                                            } else if world.save.day {
                                                13.
                                            } else {
                                                17.65
                                            };
                                        }
                                        KeyP => {
                                            world.save.sky.storm = false;
                                            world.save.climate.cycle()
                                        }
                                        F12 => snapshot = true,
                                        KeyK => world.save.sky.next(&mut world.save.climate),
                                        KeyG => world.save.sky.thunder(&mut world.save.climate),
                                        KeyY => {
                                            world.save.sky.clock = true;
                                            world.save.sky.running = !world.save.sky.running;
                                        }
                                        KeyL => {
                                            world.ortho = false;
                                            world.zoom = 7.3;
                                            world.pitch = -0.084;
                                            world.yaw = 0.62;
                                            world.focus = vec3(3., 1.95, 1.3);
                                        }
                                        KeyT => world.save.stone = !world.save.stone,
                                        KeyV => {
                                            world.ortho = !world.ortho;
                                            if world.ortho {
                                                world.pitch = world.pitch.max(0.24);
                                            }
                                        }
                                        Tab => {
                                            world.save.active = 1 - world.save.active;
                                            world.goal = None
                                        }
                                        KeyF => world.follow = !world.follow,
                                        KeyH => world.show = !world.show,
                                        KeyB => {
                                            world.tool =
                                                if world.tool.is_some() { None } else { Some(0) };
                                            world.goal = None
                                        }
                                        Digit1 | Digit2 | Digit3 | Digit4 | Digit5 | Digit6
                                        | Digit7 | Digit8 | Digit9 => {
                                            world.goal = None;
                                            world.tool = [
                                                Digit1, Digit2, Digit3, Digit4, Digit5, Digit6,
                                                Digit7, Digit8, Digit9,
                                            ]
                                            .iter()
                                            .position(|a| *a == k)
                                        }
                                        KeyR => world.turn += std::f32::consts::FRAC_PI_4,
                                        Delete if world.tool.is_some() => world.remove(),
                                        KeyZ if world.tool.is_some() => {
                                            world.save.props.pop();
                                        }
                                        F5 | F9 => {
                                            if world.slot(k == F9).is_err() {
                                                world.say("Не удалось открыть или записать файл")
                                            }
                                        }
                                        Home => {
                                            let base = world::World::new();
                                            world.focus = base.focus;
                                            world.zoom = base.zoom;
                                            world.yaw = base.yaw;
                                            world.pitch = base.pitch;
                                            world.follow = false;
                                            world.ortho = true
                                        }
                                        _ => {}
                                    }
                                }
                            } else {
                                keys.remove(&k);
                            }
                        }
                    }
                    WindowEvent::CursorMoved { position, .. } => {
                        let pos = vec2(position.x as f32, position.y as f32);
                        let delta = pos - cursor;
                        cursor = pos;
                        if drag {
                            world.yaw -= if world.ortho { -1. } else { 1. } * delta.x * 0.006;
                            world.pitch = (world.pitch + delta.y * 0.006)
                                .clamp(if world.ortho { 0.24 } else { -0.19 }, 1.52)
                        }
                        world.cursor = vec2(
                            pos.x * 2. / size.width.max(1) as f32 - 1.,
                            1. - pos.y * 2. / size.height.max(1) as f32,
                        );
                    }
                    WindowEvent::MouseInput { button, state, .. } => {
                        if button == MouseButton::Right {
                            drag = state.is_pressed()
                        } else if button == MouseButton::Left
                            && state.is_pressed()
                            && !drag
                            && (!world.show
                                || cursor.y
                                    < size.height as f32
                                        - if world.tool.is_some() { 138. } else { 80. })
                        {
                            world.place();
                            dirty = true
                        }
                    }
                    WindowEvent::MouseWheel { delta, .. } => {
                        let y = match delta {
                            MouseScrollDelta::LineDelta(_, y) => y,
                            MouseScrollDelta::PixelDelta(p) => p.y as f32 * 0.022,
                        };
                        world.zoom = (world.zoom * (-y * 0.116).exp()).clamp(2.4, 34.)
                    }
                    WindowEvent::RedrawRequested => {
                        if size.width == 0 || size.height == 0 {
                            return;
                        }
                        let now = Instant::now();
                        let elapsed = (now - last).as_secs_f32();
                        if let Some(path) = &benchmark {
                            use std::fmt::Write;
                            let phase = index / 150;
                            if phase == 5 {
                                std::fs::write(path, &samples).unwrap();
                                target.exit();
                                return;
                            }
                            if index % 150 == 0 {
                                if phase == 1 {
                                    world.save.climate = world::Climate {
                                        mode: world::Weather::Rain,
                                        water: 1.,
                                        rain: 1.,
                                        cloud: 1.,
                                    };
                                }
                                if phase == 3 {
                                    world.follow = false;
                                    world.focus = vec3(2.62, 0.33, 2.88);
                                    world.save.night = false;
                                    world.save.sky.hour = 17.65;
                                    world.save.sky.season = 3;
                                    world.save.sky.weights = Vec4::W;
                                    world.save.sky.snow = 1.;
                                    world.save.climate.water = 0.;
                                }
                                if phase == 4 {
                                    world.save.sky = sky::Sky {
                                        storm: true,
                                        ..Default::default()
                                    };
                                    world.save.climate.water = 1.;
                                }
                                if phase == 2 {
                                    world.save.night = true;
                                    world.save.sky.hour = 22.;
                                    world.save.heroes[0] = vec2(-1.92, 2.4);
                                    world.goal = Some(vec2(9., 2.4));
                                    world.follow = true;
                                }
                                dirty = true;
                            }
                            if index % 150 >= 30 {
                                writeln!(
                                    samples,
                                    "{},{},{},{:0.4}",
                                    ["dry", "rain", "night_walk", "snow", "storm"][phase],
                                    size.width,
                                    size.height,
                                    elapsed * 1000.
                                )
                                .unwrap();
                            }
                            index += 1;
                        }
                        let dt = elapsed.min(0.041);
                        last = now;
                        let key = |k| keys.contains(&k) as i32 as f32;
                        let pan = keys.contains(&ShiftLeft) || keys.contains(&ShiftRight);
                        world.step(dt, vec2(key(KeyD) - key(KeyA), key(KeyS) - key(KeyW)), pan);
                        if world.cue {
                            sky::play();
                        }
                        if !pan
                            && (key(KeyA) + key(KeyD) + key(KeyW) + key(KeyS) > 0.)
                            && (world.save.heroes[world.save.active] - world.focus.xz()).length()
                                > world.zoom * 0.325
                        {
                            world.follow = true;
                        }
                        frames += 1;
                        if (now - metric).as_secs_f32() >= 1. {
                            fps = (frames as f32 / (now - metric).as_secs_f32()).round() as u32;
                            metric = now;
                            frames = 0;
                            dirty = true;
                        }
                        if message != (world.until > world.time) {
                            dirty = true;
                            message = !message
                        }
                        let px = (dirty && world.show).then(|| {
                            ui::paint(&font, size.width as i32, size.height as i32, &world, fps)
                        });
                        dirty = false;
                        if snapshot {
                            snapshot = false;
                            if let Some(base) = std::env::var_os("LOCALAPPDATA") {
                                let dir = PathBuf::from(base)
                                    .join("EverdoorEngine/Prototype06/screenshots");
                                let stamp = std::time::SystemTime::now()
                                    .duration_since(std::time::UNIX_EPOCH)
                                    .unwrap_or_default()
                                    .as_millis();
                                if std::fs::create_dir_all(&dir).is_ok() {
                                    let file = dir.join(format!("Ford-{stamp}.png"));
                                    gpu.draw(&world, px.as_deref(), file.to_str());
                                }
                            }
                        }
                        gpu.draw(&world, px.as_deref(), None);
                        win.request_redraw();
                    }
                    _ => {}
                }
            } else if matches!(e, Event::AboutToWait) && size.width > 0 && size.height > 0 {
                win.request_redraw()
            }
        })
        .unwrap();
}
