import type { AbstractModalComponent } from '../AbstractModalComponent';
import { AbstractModalState } from './AbstractModalState';
declare class ModalState extends AbstractModalState {
    container: HTMLElement;
    constructor(name: string);
    on_enter(modal_component: AbstractModalComponent): void;
    on_exit(modal_component: AbstractModalComponent): void;
    update(modal_component: AbstractModalComponent): void;
}
export { ModalState };
