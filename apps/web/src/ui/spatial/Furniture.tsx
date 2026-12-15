import { useState } from 'react';
import { furnitureBounds, type Furniture } from '@nri/contracts/spatial';

export const furnitureLabels: Record<Furniture,string> = {
  Smith:'Кузница',Apothecary:'Лавка алхимика',Armourer:'Лавка доспехов',Merchant:'Лавка купца',
  Baker:'Пекарня',Butcher:'Мясная лавка',Fisher:'Рыбная лавка',Orchard:'Лавка зеленщика',
  PlankCounter:'Дощатый прилавок',OpenCounter:'Прилавок с полкой',Easel:'Торговая вывеска',MadderAwning:'Красный навес',SpruceAwning:'Зелёный навес',
  Balance:'Весы',Weights:'Гири',Crowns:'Монеты',Purse:'Кошель',DucatBag:'Мешочек с монетами',Apples:'Яблоки',Pears:'Груши',
  Steps:'Подставка для товаров',Bolt:'Рулон ткани',Silks:'Шёлк',Linen:'Полотно',
  Desk:'Письменный стол',Quill:'Чернильница с пером',Scrolls:'Свитки',Shelf:'Книжная полка',Library:'Книжный шкаф',
  Volumes:'Ряд книг',Stack:'Стопка книг',Herbal:'Травник',Grimoire:'Гримуар',Globe:'Глобус',Chart:'Настенная карта',
  Mortar:'Ступка',Elixir:'Эликсир',Tincture:'Настойка',Phial:'Флакон',
  Kettle:'Котёл',Stew:'Похлёбка',Skillet:'Сковорода',Copper:'Медная сковорода',Jug:'Кувшин',Pitcher:'Глазурованный кувшин',
  Block:'Разделочная доска',Paddle:'Хлебная лопата',Loaf:'Буханка',WheelCheese:'Головка сыра',Wedge:'Ломоть сыра',
  Rack:'Планка',Links:'Колбасы',Garlic:'Чеснок',Herbs:'Травы',
  Stag:'Гобелен с оленем',Crossing:'Осенний пейзаж',Antlers:'Рога',Drapes:'Шторы',Mirror:'Зеркало',
  Celadon:'Зелёная ваза',Ochre:'Охристая ваза',Carpet:'Ковёр',Runner:'Дорожка',Hide:'Шкура',
  Chair:'Стул',Settle:'Скамья',Stool:'Табурет',Trestle:'Обеденный стол',
  Backbar:'Буфет',Barstool:'Высокий табурет',Corner:'Угол стойки',Counter:'Барная стойка',ShelfStock:'Бутылки на полку',
  Brazier:'Жаровня',Hall:'Большой камин',Hearth:'Камин',Lamp:'Лампа',Lantern:'Фонарь',Sconce:'Бра',
  Trio:'Канделябр',Twin:'Парные свечи',Vigil:'Свеча',Wheel:'Люстра',
  Armoire:'Платяной шкаф',Canopy:'Кровать с пологом',Coffer:'Сундук',Dowry:'Ларь',Drawers:'Комод',
  InnBed:'Кровать',Pallet:'Тюфяк',Press:'Шкаф',Screen:'Ширма',Stand:'Тумба',
  Cask:'Бочка',Freight:'Груз',Grain:'Зерно',Keg:'Бочонок',Market:'Рыночный ящик',Open:'Открытый ящик',
  Pail:'Ведро',Produce:'Овощи',Sack:'Мешок',Tray:'Поднос',Tun:'Чан',Water:'Вода',
};
const groups: Record<string,Furniture[]> = {
  'Зал':['Trestle','Chair','Settle','Stool','Counter','Corner','Barstool','Backbar','ShelfStock'],
  'Свет':['Hearth','Hall','Brazier','Wheel','Sconce','Lamp','Lantern','Vigil','Twin','Trio'],
  'Комнаты':['Canopy','InnBed','Pallet','Armoire','Press','Screen','Stand','Coffer','Dowry','Drawers'],
  'Лавки':['Smith','Apothecary','Armourer','Merchant','Baker','Butcher','Fisher','Orchard'],
  'Рынок':['PlankCounter','OpenCounter','Easel','MadderAwning','SpruceAwning','Balance','Weights','Crowns','Purse','DucatBag','Apples','Pears','Steps','Bolt','Silks','Linen'],
  'Кабинет':['Desk','Quill','Scrolls','Shelf','Library','Volumes','Stack','Herbal','Grimoire','Globe','Chart','Mortar','Elixir','Tincture','Phial'],
  'Кухня':['Kettle','Stew','Skillet','Copper','Jug','Pitcher','Block','Paddle','Loaf','WheelCheese','Wedge','Rack','Links','Garlic','Herbs'],
  'Декор':['Stag','Crossing','Antlers','Drapes','Mirror','Celadon','Ochre','Carpet','Runner','Hide'],
  'Склад':['Market','Produce','Open','Freight','Tray','Cask','Keg','Tun','Sack','Grain','Pail','Water'],
};
export function Thumbnail({asset,lit=true}:{asset:Furniture;lit?:boolean|undefined}){
  return <img className="ford-item" alt="" src={'/ford/'+asset+(furnitureBounds[asset].light?(lit?'On':'Off'):'')+'.webp'}/>;
}
export function FurnitureTray({place,close,initial='Все'}:{initial?:string;place:(asset:Furniture)=>void; close:()=>void}){
  const [category,setCategory]=useState(initial);
  const [text,setText]=useState('');
  const items=(groups[category]??Object.values(groups).flat()).filter(key=>
    (furnitureLabels[key]+' '+key).toLowerCase().includes(text.toLowerCase().trim()));
  return <aside className="ws-paper ford-tray">
    <h2>Интерьер <button aria-label="Закрыть" onClick={close}>×</button></h2>
    <input placeholder="Найти предмет" aria-label="Найти предмет" value={text} onChange={e=>setText(e.target.value)}/>
    <div className="ford-groups">{['Все',...Object.keys(groups)].map(key=>
      <button key={key} aria-pressed={category===key} onClick={()=>setCategory(key)}>{key}</button>)}</div>
    <div className="ws-grid">{items.map(asset=>{
      const b=furnitureBounds[asset];
      return <button key={asset} onClick={()=>place(asset)}>
        <Thumbnail asset={asset}/>{furnitureLabels[asset]}
        <small>{b.width.toFixed(2)} × {b.depth.toFixed(2)} м</small>
      </button>;
    })}</div>
    {!items.length && <span>В этой категории ничего не найдено</span>}
  </aside>;
}
