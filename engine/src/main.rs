#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod actor;
mod assets;
mod gpu;
mod land;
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
            .with_title("Everdoor Engine 0.3   /   Ольховый брод")
            .with_visible(false)
            .with_inner_size(winit::dpi::PhysicalSize::new(1728, 1000))
            .with_min_inner_size(winit::dpi::PhysicalSize::new(920, 580))
            .build(&event_loop)
            .unwrap(),
    );
    std::panic::set_hook(Box::new(|info| {
        if let Some(home) = std::env::var_os("LOCALAPPDATA") {
            let p = PathBuf::from(home).join("EverdoorEngine/Prototype03");
            let _ = std::fs::create_dir_all(&p);
            let _ = std::fs::write(p.join("error.log"), info.to_string());
        }
        eprintln!("{info}");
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
    meshes.extend([land::crossing(true), land::tree(true), land::marker()]);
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
    let mut gpu = pollster::block_on(gpu::Gpu::new(win.clone(), atlas, meshes, actors));
    let mut world = world::World::new();
    let mut size = win.inner_size();
    world.aspect = size.width as f32 / size.height as f32;
    if let Some(dir) = shots {
        std::fs::create_dir_all(&dir).unwrap();
        for name in [
            "Ford", "Stone", "Day", "Inn", "Night", "Market", "Plan", "Dusk", "Bank", "Street",
            "Oak", "Walk", "Build",
        ] {
            world.show = name == "Build";
            world.save.stone = name == "Stone";
            world.ortho = matches!(name, "Ford" | "Stone" | "Day" | "Night" | "Plan" | "Dusk");
            world.save.night = name == "Night";
            world.dark = if name == "Day" {
                0.
            } else if name == "Night" {
                1.
            } else {
                0.665
            };
            (world.focus, world.zoom, world.yaw, world.pitch) = match name {
                "Inn" => (vec3(-7.9, 1.87, -1.55), 11.5, 0.45, 0.36),
                "Night" => (vec3(0., 0.8, 1.2), 20., 0.707, 0.56),
                "Market" => (vec3(13.38, 0.8, 0.414), 9.44, -0.68, 0.431),
                "Build" => (vec3(-7.5, 0.612, 2.1), 8.42, 0.19, 0.562),
                "Dusk" => (vec3(2.14, 0.47, 2.83), 16.45, 0.592, 0.51),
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
    win.set_visible(true);
    let mut last = Instant::now();
    let mut metric = last;
    let mut frames = 0;
    let mut fps = 0;
    let mut keys = HashSet::new();
    let mut drag = false;
    let mut cursor = Vec2::ZERO;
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
                                            (world.save.night, world.save.day) = (
                                                !world.save.night && !world.save.day,
                                                world.save.night,
                                            )
                                        }
                                        KeyT => world.save.stone = !world.save.stone,
                                        KeyV => world.ortho = !world.ortho,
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
                            world.pitch = (world.pitch + delta.y * 0.006).clamp(0.24, 1.52)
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
                        let dt = (now - last).as_secs_f32().min(0.041);
                        last = now;
                        let key = |k| keys.contains(&k) as i32 as f32;
                        let pan = keys.contains(&ShiftLeft) || keys.contains(&ShiftRight);
                        world.step(dt, vec2(key(KeyD) - key(KeyA), key(KeyS) - key(KeyW)), pan);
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
