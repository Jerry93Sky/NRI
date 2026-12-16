use crate::actor::Actor;
use crate::{assets::*, world::*};
use glam::*;
use std::sync::Arc;
use wgpu::{util::DeviceExt, *};
use winit::window::Window;
const DEP: TextureFormat = TextureFormat::Depth32Float;
pub struct Gpu {
    d: Device,
    q: Queue,
    surface: Surface<'static>,
    config: SurfaceConfiguration,
    models: Vec<(Buffer, u32)>,
    inst: Buffer,
    uniform: Buffer,
    actors: [Actor; 2],
    params: [Vec4; 128],
    mirror: TextureView,
    road: TextureView,
    road_uniform: Buffer,
    roadglobal: BindGroup,
    mirror_depth: TextureView,
    reflection: RenderPipeline,
    refmap: BindGroup,
    refglobal: BindGroup,
    scene: TextureView,
    post: RenderPipeline,
    global: [BindGroup; 2],
    maps: BindGroup,
    lit: RenderPipeline,
    depth: TextureView,
    shadow: RenderPipeline,
    shadowmap: TextureView,
    ui: RenderPipeline,
    ui_texture: Texture,
    overlay: BindGroup,
}
fn tex(
    d: &Device,
    w: u32,
    h: u32,
    format: TextureFormat,
    usage: TextureUsages,
    layers: u32,
    mips: u32,
) -> Texture {
    d.create_texture(&TextureDescriptor {
        label: None,
        size: Extent3d {
            width: w,
            height: h,
            depth_or_array_layers: layers,
        },
        mip_level_count: mips,
        sample_count: 1,
        dimension: TextureDimension::D2,
        format,
        usage,
        view_formats: &[],
    })
}
fn view(t: &Texture) -> TextureView {
    t.create_view(&Default::default())
}
fn depth(d: &Device, w: u32, h: u32) -> TextureView {
    view(&tex(
        d,
        w,
        h,
        DEP,
        TextureUsages::RENDER_ATTACHMENT | TextureUsages::TEXTURE_BINDING,
        1,
        1,
    ))
}
fn hud(d: &Device, p: &RenderPipeline, w: u32, h: u32) -> (Texture, BindGroup) {
    let t = tex(
        d,
        w,
        h,
        TextureFormat::Rgba8UnormSrgb,
        TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST,
        1,
        1,
    );
    let bg = d.create_bind_group(&BindGroupDescriptor {
        label: None,
        layout: &p.get_bind_group_layout(0),
        entries: &[BindGroupEntry {
            binding: 0,
            resource: BindingResource::TextureView(&view(&t)),
        }],
    });
    (t, bg)
}
impl Gpu {
    pub async fn new(
        window: Arc<Window>,
        atlas: Atlas,
        meshes: Vec<Mesh>,
        actors: [Actor; 2],
    ) -> Self {
        let size = window.inner_size();
        let instance = Instance::default();
        let surface = instance.create_surface(window).unwrap();
        let adapter = instance
            .request_adapter(&RequestAdapterOptions {
                power_preference: PowerPreference::HighPerformance,
                compatible_surface: Some(&surface),
                force_fallback_adapter: false,
            })
            .await
            .unwrap();
        use std::io::Write;
        let _ = writeln!(std::io::stdout(), "{:?}", adapter.get_info());
        let (d, q) = adapter
            .request_device(&DeviceDescriptor::default(), None)
            .await
            .unwrap();
        let mut config = surface
            .get_default_config(&adapter, size.width.max(1), size.height.max(1))
            .unwrap();
        config.format = surface
            .get_capabilities(&adapter)
            .formats
            .into_iter()
            .find(|f| f.is_srgb())
            .unwrap();
        surface.configure(&d, &config);
        let mut models = vec![];
        for mesh in meshes {
            let buffer = d.create_buffer_init(&util::BufferInitDescriptor {
                label: None,
                contents: bytemuck::cast_slice(&mesh.0),
                usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
            });
            models.push((buffer, mesh.0.len() as u32));
        }
        let make = |size, usage| {
            d.create_buffer(&BufferDescriptor {
                label: None,
                size,
                usage: usage | BufferUsages::COPY_DST,
                mapped_at_creation: false,
            })
        };
        let uniform = make(2544, BufferUsages::UNIFORM);
        let inst = make(32 * 512, BufferUsages::VERTEX);
        let mut params = [vec4(0., 0.77, 0., 0.); 128];
        for (id, val) in atlas.params {
            params[id as usize] = val;
        }
        let texture = tex(
            &d,
            TEX,
            TEX,
            TextureFormat::Rgba8UnormSrgb,
            TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST,
            atlas.maps.len() as u32,
            8,
        );
        for (layer, mut im) in atlas.maps.into_iter().enumerate() {
            for level in 0..8 {
                let dim = TEX >> level;
                if level > 0 {
                    im = image::imageops::resize(
                        &im,
                        dim,
                        dim,
                        image::imageops::FilterType::Triangle,
                    );
                }
                q.write_texture(
                    ImageCopyTexture {
                        texture: &texture,
                        mip_level: level,
                        origin: Origin3d {
                            x: 0,
                            y: 0,
                            z: layer as u32,
                        },
                        aspect: TextureAspect::All,
                    },
                    &im,
                    ImageDataLayout {
                        offset: 0,
                        bytes_per_row: Some(dim * 4),
                        rows_per_image: None,
                    },
                    Extent3d {
                        width: dim,
                        height: dim,
                        depth_or_array_layers: 1,
                    },
                );
            }
        }
        let shadowmap = depth(&d, 4096, 4096);
        let module = d.create_shader_module(ShaderModuleDescriptor {
            label: Some("Ford"),
            source: ShaderSource::Wgsl(
                concat!(include_str!("ford.wgsl"), "\n", include_str!("sky.wgsl")).into(),
            ),
        });
        let create = |name: &str, shadow: bool| {
            let bufs = [
                VertexBufferLayout {
                    array_stride: 48,
                    step_mode: VertexStepMode::Vertex,
                    attributes: &vertex_attr_array![0=>Float32x3,1=>Float32x3,2=>Float32x2,3=>Float32x3,4=>Float32],
                },
                VertexBufferLayout {
                    array_stride: 32,
                    step_mode: VertexStepMode::Instance,
                    attributes: &vertex_attr_array![5=>Float32x4,6=>Float32x4],
                },
            ];
            let targets = [Some(config.format.into())];
            d.create_render_pipeline(&RenderPipelineDescriptor {
                label: Some(name),
                layout: None,
                vertex: VertexState {
                    module: &module,
                    entry_point: name,
                    compilation_options: Default::default(),
                    buffers: &bufs,
                },
                primitive: Default::default(),
                depth_stencil: Some(DepthStencilState {
                    format: DEP,
                    depth_write_enabled: true,
                    depth_compare: CompareFunction::Less,
                    stencil: Default::default(),
                    bias: Default::default(),
                }),
                multisample: Default::default(),
                fragment: if shadow {
                    None
                } else {
                    Some(FragmentState {
                        module: &module,
                        entry_point: "fs",
                        compilation_options: Default::default(),
                        targets: &targets,
                    })
                },
                multiview: None,
            })
        };
        let lit = create("vs", false);
        let shadow = create("shadow", true);
        let reflection = create("reflected", false);
        let mirror = view(&tex(
            &d,
            1152,
            768,
            config.format,
            TextureUsages::TEXTURE_BINDING | TextureUsages::RENDER_ATTACHMENT,
            1,
            1,
        ));
        let road = view(&tex(
            &d,
            1152,
            768,
            config.format,
            TextureUsages::TEXTURE_BINDING | TextureUsages::RENDER_ATTACHMENT,
            1,
            1,
        ));
        let placeholder = view(&tex(
            &d,
            1,
            1,
            config.format,
            TextureUsages::TEXTURE_BINDING,
            1,
            1,
        ));
        let mirror_depth = depth(&d, 1152, 768);
        let road_uniform = make(2544, BufferUsages::UNIFORM);
        let group = |p: &RenderPipeline, uniform: &Buffer| {
            d.create_bind_group(&BindGroupDescriptor {
                label: None,
                layout: &p.get_bind_group_layout(0),
                entries: &[BindGroupEntry {
                    binding: 0,
                    resource: uniform.as_entire_binding(),
                }],
            })
        };
        let roadglobal = group(&reflection, &road_uniform);
        let refglobal = group(&reflection, &uniform);
        let global = [group(&shadow, &uniform), group(&lit, &uniform)];
        let sample = d.create_sampler(&SamplerDescriptor {
            address_mode_u: AddressMode::Repeat,
            address_mode_v: AddressMode::Repeat,
            mag_filter: FilterMode::Linear,
            min_filter: FilterMode::Linear,
            mipmap_filter: FilterMode::Linear,
            anisotropy_clamp: 4,
            ..Default::default()
        });
        let compare = d.create_sampler(&SamplerDescriptor {
            compare: Some(CompareFunction::LessEqual),
            min_filter: FilterMode::Linear,
            mag_filter: FilterMode::Linear,
            ..Default::default()
        });
        let make_maps = |pipeline: &RenderPipeline, mirror: &TextureView, road: &TextureView| {
            d.create_bind_group(&BindGroupDescriptor {
                label: None,
                layout: &pipeline.get_bind_group_layout(1),
                entries: &[
                    BindGroupEntry {
                        binding: 0,
                        resource: BindingResource::TextureView(&view(&texture)),
                    },
                    BindGroupEntry {
                        binding: 1,
                        resource: BindingResource::Sampler(&sample),
                    },
                    BindGroupEntry {
                        binding: 2,
                        resource: BindingResource::TextureView(&shadowmap),
                    },
                    BindGroupEntry {
                        binding: 3,
                        resource: BindingResource::Sampler(&compare),
                    },
                    BindGroupEntry {
                        binding: 4,
                        resource: BindingResource::TextureView(mirror),
                    },
                    BindGroupEntry {
                        binding: 5,
                        resource: BindingResource::TextureView(road),
                    },
                ],
            })
        };
        let maps = make_maps(&lit, &mirror, &road);
        let refmap = make_maps(&reflection, &placeholder, &placeholder);
        let module=d.create_shader_module(ShaderModuleDescriptor{label:None,source:ShaderSource::Wgsl("@group(0) @binding(0) var t:texture_2d<f32>; @vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {return vec4f(f32((i<<1u)&2u)*2.-1.,f32(i&2u)*2.-1.,0.,1.);} @fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{return textureLoad(t,vec2i(p.xy),0);}".into())});
        let ui = d.create_render_pipeline(&RenderPipelineDescriptor {
            label: None,
            layout: None,
            vertex: VertexState {
                module: &module,
                entry_point: "vs",
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(FragmentState {
                module: &module,
                entry_point: "fs",
                compilation_options: Default::default(),
                targets: &[Some(ColorTargetState {
                    format: config.format,
                    blend: Some(BlendState::ALPHA_BLENDING),
                    write_mask: ColorWrites::ALL,
                })],
            }),
            multiview: None,
        });
        let module = d.create_shader_module(ShaderModuleDescriptor {
            label: None,
            source: ShaderSource::Wgsl(
                concat!(include_str!("post.wgsl"), "\n", include_str!("sky.wgsl")).into(),
            ),
        });
        let post = d.create_render_pipeline(&RenderPipelineDescriptor {
            label: None,
            layout: None,
            vertex: VertexState {
                module: &module,
                entry_point: "vs",
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(FragmentState {
                module: &module,
                entry_point: "fs",
                compilation_options: Default::default(),
                targets: &[Some(ColorTargetState {
                    format: config.format,
                    blend: None,
                    write_mask: ColorWrites::ALL,
                })],
            }),
            multiview: None,
        });

        let scene = view(&tex(
            &d,
            config.width,
            config.height,
            config.format,
            TextureUsages::TEXTURE_BINDING | TextureUsages::RENDER_ATTACHMENT,
            1,
            1,
        ));
        let (ui_texture, overlay) = hud(&d, &ui, config.width, config.height);
        let depth = depth(&d, config.width, config.height);
        Self {
            actors,
            params,
            mirror,
            road,
            road_uniform,
            roadglobal,
            mirror_depth,
            reflection,
            refmap,
            refglobal,
            scene,
            post,
            d,
            q,
            surface,
            config,
            models,
            inst,
            uniform,
            global,
            maps,
            lit,
            depth,
            shadow,
            shadowmap,
            ui,
            ui_texture,
            overlay,
        }
    }
    pub fn resize(&mut self, w: u32, h: u32) {
        if w == 0 || h == 0 {
            return;
        }
        self.config.width = w;
        self.config.height = h;
        self.surface.configure(&self.d, &self.config);
        self.scene = view(&tex(
            &self.d,
            w,
            h,
            self.config.format,
            TextureUsages::TEXTURE_BINDING | TextureUsages::RENDER_ATTACHMENT,
            1,
            1,
        ));
        self.depth = depth(&self.d, w, h);
        (self.ui_texture, self.overlay) = hud(&self.d, &self.ui, w, h);
    }
    pub fn draw(&mut self, world: &World, ui: Option<&[u8]>, capture: Option<&str>) {
        let (w, h) = (self.config.width, self.config.height);
        if let Some(px) = ui {
            self.q.write_texture(
                self.ui_texture.as_image_copy(),
                px,
                ImageDataLayout {
                    offset: 0,
                    bytes_per_row: Some(w * 4),
                    rows_per_image: None,
                },
                self.ui_texture.size(),
            )
        }
        let (vp, eye) = world.camera();
        let sun = Mat4::orthographic_rh(-22., 22., -22., 22., 0.1, 100.)
            * Mat4::look_at_rh(world.save.sky.direction() * 41., Vec3::ZERO, Vec3::Y);
        let mut data = [Vec4::ZERO; 159];
        data[22..150].copy_from_slice(&self.params);
        let weather = world.save.climate;
        let sky = world.save.sky;
        data[154] = vec4(
            weather.rain * (1. - sky.cold()),
            weather.water,
            weather.cloud,
            0.,
        );
        data[158] = vec4(if world.save.stone { 1. } else { 0. }, 0., 0., 0.);
        data[155] = sky.weights;
        data[156] = sky.direction().extend(sky.elevation());
        data[157] = vec4(
            sky.snow,
            weather.rain * sky.cold(),
            sky.flash(),
            if sky.storm { 1. } else { 0. },
        );
        data[150..154].copy_from_slice(&vp.inverse().to_cols_array_2d().map(Vec4::from));
        data[..4].copy_from_slice(&vp.to_cols_array_2d().map(Vec4::from));
        data[4..8].copy_from_slice(&sun.to_cols_array_2d().map(Vec4::from));
        data[8] = eye.extend(if world.ortho { 1. } else { 0. });
        data[9] = vec4(world.time, world.dark, w as f32, h as f32);
        for (i, actor) in self.actors.iter_mut().enumerate() {
            if let Some(mesh) = actor.pose(world.walking && world.save.active == i, world.time) {
                self.q
                    .write_buffer(&self.models[12 + i].0, 0, bytemuck::cast_slice(&mesh.0));
            }
        }
        let list = world.instances();
        let mut lamps: Vec<_> = list
            .iter()
            .filter(|o| o.id == LAMP && o.flag == 0.)
            .collect();
        lamps.sort_by(|a, b| {
            a.p.distance_squared(world.focus)
                .total_cmp(&b.p.distance_squared(world.focus))
        });
        for (l, item) in data[10..22].iter_mut().zip(lamps) {
            *l = (item.p + vec3(0.386 * item.angle.cos(), 1.465, -0.386 * item.angle.sin()))
                .extend(5.5);
        }
        let mut v = vec![];
        for item in &list {
            v.push(item.p.extend(item.scale));
            v.push(vec4(
                item.angle.cos(),
                item.angle.sin(),
                item.flag,
                item.brightness,
            ));
        }
        self.q.write_buffer(&self.inst, 0, bytemuck::cast_slice(&v));
        self.q
            .write_buffer(&self.uniform, 0, bytemuck::cast_slice(&data));
        if weather.water > 0.001 {
            data[154].w = 1.;
            self.q
                .write_buffer(&self.road_uniform, 0, bytemuck::cast_slice(&data));
        }
        let frame = if capture.is_none() {
            match self.surface.get_current_texture() {
                Ok(f) => Some(f),
                Err(SurfaceError::Lost | SurfaceError::Outdated) => {
                    self.surface.configure(&self.d, &self.config);
                    return;
                }
                Err(_) => return,
            }
        } else {
            None
        };
        let out = if frame.is_none() {
            Some(tex(
                &self.d,
                w,
                h,
                self.config.format,
                TextureUsages::RENDER_ATTACHMENT | TextureUsages::COPY_SRC,
                1,
                1,
            ))
        } else {
            None
        };
        let target = view(
            out.as_ref()
                .unwrap_or_else(|| &frame.as_ref().unwrap().texture),
        );
        let mut enc = self.d.create_command_encoder(&Default::default());
        let color = |load| {
            Some(RenderPassColorAttachment {
                view: &target,
                resolve_target: None,
                ops: Operations {
                    load,
                    store: StoreOp::Store,
                },
            })
        };
        for j in [0, 1, 3, 2] {
            if j == 3 && weather.water <= 0.001 {
                continue;
            }
            let colors = [Some(RenderPassColorAttachment {
                view: if j == 3 {
                    &self.road
                } else if j == 1 {
                    &self.mirror
                } else {
                    &self.scene
                },
                resolve_target: None,
                ops: Operations {
                    load: LoadOp::Clear(Color {
                        r: 0.186,
                        g: 0.25,
                        b: 0.389,
                        a: if j == 2 { 1. } else { 0. },
                    }),
                    store: StoreOp::Store,
                },
            })];
            let mut pass = enc.begin_render_pass(&RenderPassDescriptor {
                label: None,
                color_attachments: if j == 0 { &[] } else { &colors },
                depth_stencil_attachment: Some(RenderPassDepthStencilAttachment {
                    view: if j == 0 {
                        &self.shadowmap
                    } else if j == 1 || j == 3 {
                        &self.mirror_depth
                    } else {
                        &self.depth
                    },
                    depth_ops: Some(Operations {
                        load: LoadOp::Clear(1.),
                        store: StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(if j == 0 {
                &self.shadow
            } else if j == 1 || j == 3 {
                &self.reflection
            } else {
                &self.lit
            });
            pass.set_bind_group(
                0,
                if j == 3 {
                    &self.roadglobal
                } else if j == 1 {
                    &self.refglobal
                } else {
                    &self.global[j / 2]
                },
                &[],
            );
            if j != 0 {
                pass.set_bind_group(
                    1,
                    if j == 1 || j == 3 {
                        &self.refmap
                    } else {
                        &self.maps
                    },
                    &[],
                );
            }
            pass.set_vertex_buffer(1, self.inst.slice(..));
            for (i, item) in list.iter().enumerate() {
                if matches!(item.id, 10 | 20) && j != 0 {
                    let mut center = item.p + Vec3::Y * 2.15 * item.scale;
                    if j == 1 || j == 3 {
                        center.y = if j == 1 {
                            -2.142 - center.y
                        } else {
                            0.022 - center.y
                        };
                    }
                    let clip = vp * center.extend(1.);
                    let radius = if item.id == 20 { 4.6 } else { 3.65 } * item.scale;
                    let a = vp.row(3);
                    let outside = |axis: usize| {
                        let plane = vp.row(axis) * clip[axis].signum() - a;
                        clip[axis].abs() - clip.w > radius * plane.truncate().length()
                    };
                    if outside(0) || outside(1) {
                        continue;
                    }
                }
                if j == 3 && (item.id == 22 || item.id == 0) {
                    continue;
                }
                if j == 0 && (item.id == 0 || item.flag > 0.) {
                    continue;
                }
                let (buf, n) = &self.models[item.id];
                pass.set_vertex_buffer(0, buf.slice(..));
                pass.draw(0..*n, i as u32..i as u32 + 1);
            }
        }
        {
            let bg = self.d.create_bind_group(&BindGroupDescriptor {
                label: None,
                layout: &self.post.get_bind_group_layout(0),
                entries: &[
                    BindGroupEntry {
                        binding: 0,
                        resource: BindingResource::TextureView(&self.scene),
                    },
                    BindGroupEntry {
                        binding: 1,
                        resource: BindingResource::TextureView(&self.depth),
                    },
                    BindGroupEntry {
                        binding: 2,
                        resource: self.uniform.as_entire_binding(),
                    },
                    BindGroupEntry {
                        binding: 3,
                        resource: BindingResource::TextureView(&self.shadowmap),
                    },
                ],
            });
            let mut pass = enc.begin_render_pass(&RenderPassDescriptor {
                label: None,
                color_attachments: &[color(LoadOp::Clear(Color::BLACK))],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.post);
            pass.set_bind_group(0, &bg, &[]);
            pass.draw(0..3, 0..1);
        }
        if world.show {
            let mut pass = enc.begin_render_pass(&RenderPassDescriptor {
                label: None,
                color_attachments: &[color(LoadOp::Load)],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.ui);
            pass.set_bind_group(0, &self.overlay, &[]);
            pass.draw(0..3, 0..1);
        }
        if let Some(t) = out {
            let stride = (w * 4 + 255) & !255;
            let buffer = self.d.create_buffer(&BufferDescriptor {
                label: None,
                size: (stride * h) as u64,
                usage: BufferUsages::COPY_DST | BufferUsages::MAP_READ,
                mapped_at_creation: false,
            });
            enc.copy_texture_to_buffer(
                t.as_image_copy(),
                ImageCopyBuffer {
                    buffer: &buffer,
                    layout: ImageDataLayout {
                        offset: 0,
                        bytes_per_row: Some(stride),
                        rows_per_image: None,
                    },
                },
                t.size(),
            );
            self.q.submit([enc.finish()]);
            buffer.slice(..).map_async(MapMode::Read, |r| r.unwrap());
            self.d.poll(Maintain::Wait);
            let mapped = buffer.slice(..).get_mapped_range();
            let mut px = vec![];
            for row in mapped.chunks(stride as usize) {
                px.extend_from_slice(&row[..w as usize * 4]);
            }
            if self.config.format == TextureFormat::Bgra8UnormSrgb {
                for p in px.chunks_mut(4) {
                    p.swap(0, 2)
                }
            }
            image::save_buffer(capture.unwrap(), &px, w, h, image::ColorType::Rgba8).unwrap();
        } else {
            self.q.submit([enc.finish()]);
            frame.unwrap().present();
        }
    }
}
