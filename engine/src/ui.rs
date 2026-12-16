use crate::world::World;
use fontdue::Font;
struct Paint<'a> {
    w: i32,
    h: i32,
    font: &'a Font,
    p: Vec<u8>,
}
impl Paint<'_> {
    fn rect(&mut self, x: i32, y: i32, w: i32, h: i32, c: [u8; 4]) {
        for j in y.max(0)..(y + h).min(self.h) {
            for i in x.max(0)..(x + w).min(self.w) {
                let k = ((j * self.w + i) * 4) as usize;
                self.p[k..k + 4].copy_from_slice(&c)
            }
        }
    }
    fn text(&mut self, mut x: i32, y: i32, h: f32, s: &str, c: [u8; 4]) {
        for ch in s.chars() {
            let (m, a) = self.font.rasterize(ch, h);
            for i in 0..a.len() {
                let t = a[i] as u32;
                if t == 0 {
                    continue;
                }
                let u = x + m.xmin + (i % m.width) as i32;
                let v = y - m.ymin - m.height as i32 + (i / m.width) as i32;
                if u < 0 || u >= self.w || v < 0 || v >= self.h {
                    continue;
                }
                let k = ((v * self.w + u) * 4) as usize;
                for (o, b) in self.p[k..k + 4].iter_mut().zip(c) {
                    *o = ((t * b as u32 + (255 - t) * (*o as u32)) / 255) as u8
                }
            }
            x += m.advance_width.round() as i32;
        }
    }
}
pub fn paint(font: &Font, w: i32, h: i32, g: &World, fps: u32) -> Vec<u8> {
    let mut a = Paint {
        font,
        w,
        h,
        p: vec![0; (w * h * 4) as usize],
    };
    let ink = [13, 23, 26, 232];
    let gold = [242, 196, 115, 255];
    let fg = [248, 242, 219, 255];
    a.rect(22, 22, 244, 104, ink);
    a.rect(22, 22, 3, 104, gold);
    a.text(43, 48, 13., "E V E R D O O R    /    0.5", gold);
    a.text(42, 80, 24., "Ольховый брод", fg);
    a.text(43, 110, 14., "T   Мост      V   Проекция", gold);
    a.rect(w - 215, 22, 193, 166, ink);
    a.text(
        w - 198,
        50,
        16.,
        if g.save.sky.clock {
            "N   Время"
        } else if g.save.night {
            "N   Ночь"
        } else if g.save.day {
            "N   День"
        } else {
            "N   Сумерки"
        },
        gold,
    );
    a.text(
        w - 111,
        50,
        15.,
        &if fps == 0 {
            "3D  /  ПК".into()
        } else {
            format!("{fps} FPS")
        },
        fg,
    );
    let climate = g.save.climate;
    use crate::world::Weather::*;
    let sky = g.save.sky;
    let label = if sky.storm {
        "Гроза"
    } else if climate.mode == Rain && sky.cold() > 0.5 {
        "Снег"
    } else {
        match climate.mode {
            Clear => "Ясно",
            Cloud => "Облачно",
            Rain => "Дождь",
            Clearing => "Прояснение",
        }
    };
    a.text(w - 198, 81, 15., &format!("P   {label}"), fg);
    a.rect(w - 198, 91, 157, 3, [75, 81, 80, 255]);
    a.rect(
        w - 198,
        91,
        (157. * climate.water.max(sky.snow)) as i32,
        3,
        [117, 196, 233, 255],
    );
    a.text(
        w - 198,
        118,
        15.,
        &format!("K   {}     G   Гроза", crate::sky::Sky::NAMES[sky.season]),
        gold,
    );
    a.text(
        w - 198,
        145,
        15.,
        &format!(
            "Y   {:02}:{:02}   {}",
            sky.hour as u32,
            ((sky.hour.fract() * 60.) as u32).min(59),
            if sky.running {
                "Ход суток"
            } else {
                "Пауза"
            }
        ),
        fg,
    );
    a.text(w - 198, 170, 14., "L   Небо     Home   Брод", gold);
    let x = (w - 868) / 2;
    a.rect(x, h - 78, 868, 56, ink);
    a.text(
        x + 20,
        h - 44,
        17.,
        if g.save.active == 0 {
            "Tab   Мира"
        } else {
            "Tab   Ян"
        },
        gold,
    );
    a.text(x+145,h-44,16.,"WASD   Идти      ПКМ   Камера      F   Следовать      B   Строить      F5   Сохранить      F9   Загрузить",fg);
    if let Some(k) = g.tool {
        a.rect(x, h - 136, 868, 50, ink);
        a.text(x+18,h-105,16.,&format!("{}   {}    •    1–9   Сменить     R   Повернуть     ЛКМ   Поставить     Del   Убрать     Z   Отменить",k+1,["Бочка","Мешок","Дерево","Фонарь","Лавка","Окно","Камень","Проём","Скамья"][k]),gold);
    }
    if g.until > g.time {
        a.rect(w / 2 - 168, 22, 336, 43, ink);
        a.text(w / 2 - 151, 50, 15., &g.msg, fg);
    }
    a.p
}
