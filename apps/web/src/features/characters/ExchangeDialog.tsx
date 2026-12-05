import {useEffect,useRef,type ReactNode} from 'react';

export function ExchangeDialog({ru,close,children}:{ru:boolean;close:()=>void;children:ReactNode}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const node=dialog.current;
    node?.showModal();
    return ()=>node?.close();
  },[]);
  return <dialog ref={dialog} className="character-studio item-exchange-dialog" aria-label={ru?'Добыча и обмен':'Loot and trade'}
    onCancel={event=>{event.preventDefault();close();}}>
    <button className="quiet-button" type="button" onClick={close}>{ru?'Закрыть':'Close'}</button>
    {children}
  </dialog>;
}
