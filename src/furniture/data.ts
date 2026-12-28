import file from '../data/furniture.json';
import { DIR } from '../pad/data';
import { joinRooms, type FurnitureFile } from './counts';

export const COUNT_ROOMS = joinRooms(file as unknown as FurnitureFile, DIR.units);
