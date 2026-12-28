// Common rooms, lobbies, stairs and parking of Sail and Surf, traced from the 2019
// architect sheets A02-01 to A02-05 (east = Sail, west = Surf). Feet, from the same
// level 3 origin as src/tower/layout.ts, x east and y south. Traced to about half a foot.
// Furniture follows the pieces drawn on the sheets where they are drawn; nobody has
// checked it on site. Room names and codes are the sheets' own.
//
// rects: [x0, y0, x1, y1]. doors: [x, y, way through, width, 'out' for a street door].
// links: strips of corridor joining the room to the drawn hall.
// set: [group, x, y, facing in degrees (0 = south, 90 = east), count].
export type PlanDoor = [number, number, 'x' | 'z', number, 'out'?];
export type PlanSet = [string, number, number, number?, number?];
export interface PlanSpace {
  code: string; name: string; kind: string;
  rects: [number, number, number, number][];
  doors?: PlanDoor[]; links?: [number, number, number, number][]; set?: PlanSet[];
}

export const COMMON_PLAN: Record<string, PlanSpace[]> = {
  'surf-1': [
    { code: '150', name: 'Lobby', kind: 'lobby', rects: [[199.3, 11.8, 223.5, 48.1], [175, 40.1, 199.3, 48.1]], doors: [[223.5, 31.6, 'x', 6, 'out'], [194.5, 48.3, 'z', 4], [198.9, 16, 'x', 5]], set: [['round', 218.3, 20.1, 0, 4], ['round', 218.3, 27.7, 0, 4], ['round', 218.3, 42, 0, 4], ['reception', 204.2, 29.1, 90], ['plant', 201.6, 46.4], ['mat', 221.2, 31.6, 90]] },
    { code: '151', name: 'Res Lounge', kind: 'lounge', rects: [[203.8, -10, 220.5, 11.8]], doors: [[214, 11.8, 'z', 11], [205.9, -10, 'z', 3.5, 'out']], set: [['round', 212.7, -3.5, 0, 4], ['round', 212.7, 4.3, 0, 4], ['sofa', 218.6, 7, -90], ['screen', 204.4, 2.8, 90], ['plant', 218.6, -8.3]] },
    { code: '175', name: 'Vestibule', kind: 'foyer', rects: [[189.9, 20.3, 198.4, 40.1]], doors: [[194.5, 40.1, 'z', 5], [194.5, 20.3, 'z', 5]], set: [['elevator', 189.8, 25.7, 90], ['elevator', 189.8, 34.5, 90]] },
    { code: '156', name: 'Laundry', kind: 'laundry', rects: [[157.5, 22.6, 166.7, 41.3]], doors: [[159.4, 22.6, 'z', 3.5]], set: [['washer', 165.2, 26.5, -90, 3], ['washer', 165.2, 35.5, -90, 4], ['folding', 159.7, 39.9, 180]] },
    { code: '158', name: 'Meeting Room', kind: 'meeting', rects: [[89, -9.6, 122.7, 15.2]], doors: [[105.4, 15.2, 'z', 6], [103, -9.6, 'z', 6, 'out']], set: [['oval', 103.7, 0.7, 90, 14], ['screen', 89.8, 0.2, 90], ['plant', 120.4, -7.2], ['plant', 91.5, -7.2]] },
    { code: '159', name: 'Res Study', kind: 'study', rects: [[-10.1, -10, 11.9, 5.5]], doors: [[11.9, -0.6, 'x', 7]], links: [[11.9, -12.8, 18.4, 17.2]], set: [['desks', 0.2, 3.8, 0, 6], ['table', 0.5, -5.7, 90, 4], ['plant', -8.3, -7.9]] },
    { code: '161', name: 'Vending', kind: 'vending', rects: [[21.8, 30.1, 32.3, 39.8]], doors: [[21.8, 33.8, 'x', 5]], set: [['vend', 30.8, 35, -90, 3]] },
    { code: '162', name: 'Lobby', kind: 'lobby', rects: [[-8.6, 40.1, 40.8, 73.5]], doors: [[-8.6, 52.5, 'x', 6, 'out'], [40.8, 54.9, 'x', 6], [18.9, 40.1, 'z', 6.5], [18.9, 73.5, 'z', 5]], set: [['table', 31.6, 46.7, 90, 10], ['round', 8.7, 66.4, 0, 4], ['sofaset', -1.8, 66.7, 90, 2], ['sofaset', 30.8, 67.3, 0, 2], ['plant', -6.6, 42.3], ['plant', 38.9, 71.5], ['plant', -6.6, 71.5], ['screen', -7.8, 62.2, 90]] },
    { code: '164', name: 'Res Study', kind: 'study', rects: [[-12.9, 96.8, 11.7, 107.6]], doors: [[11.7, 101.2, 'x', 5], [-12.9, 102, 'x', 3.5, 'out']], links: [[11.7, 96.8, 16, 107.6]], set: [['round', -6.6, 103.2, 0, 3], ['desks', 5.3, 105.8, 0, 3]] },
    { code: '167', name: 'Res Studio', kind: 'studio', rects: [[-10.1, 142.1, 19.4, 157.2]], doors: [[15.1, 142.1, 'z', 4]], links: [[11.9, 131.7, 19.2, 142.1]], set: [['work', -1.3, 149.2, 90], ['work', 6.7, 149.2, 90], ['easel', -7.9, 144.5, 45], ['plant', -8.3, 155.3]] },
    { code: '1S4', name: 'Stairwell', kind: 'stair', rects: [[191.6, -12.8, 203.2, 11.6]], doors: [[194.3, 11.6, 'z', 3]] },
    { code: '1S5', name: 'Stairwell', kind: 'stair', rects: [[20.1, 133.4, 31.6, 160.3]], doors: [[21.1, 136, 'x', 3]] },
    { code: '1E2', name: 'Elevator', kind: 'elevator', rects: [[180.8, 20.6, 189.4, 39.8]] },
    { code: 'x', name: 'Staff and utility rooms', kind: 'closed', rects: [[167, 22.6, 180.3, 39.8], [167, 41.3, 175, 48.1], [21.8, 22.6, 32.3, 29.8], [21.8, 108, 32.3, 125.8], [179.6, 108, 191.6, 125.8], [191.6, 142.1, 223.5, 160.6]] },
    { code: 'court', name: 'Courtyard', kind: 'courtyard', rects: [[54.7, 47.7, 157.5, 100.9], [47.2, 40.1, 54.7, 107.5], [157.5, 40.1, 167, 107.5]] },
    { code: 'passage', name: 'Covered passage', kind: 'passage', rects: [[167, 48.4, 224.2, 84.6]], doors: [[195, 84.7, 'z', 4]], set: [['planter', 175, 50.1, 90, 2.4], ['bench', 210.6, 50.1, 0], ['planter', 175, 83, 90, 2.4], ['bench', 210.6, 83, 180], ['gate', 198.8, 66.4, 90]] },
  ],
  'surf-2': [
    { code: '259', name: 'Res Lab', kind: 'lab', rects: [[-10.1, -10.1, 18.4, 5.5]], doors: [[15.2, 5.5, 'z', 5]], links: [[12.1, 5.5, 18.4, 17.5]], set: [['round', -5.2, -5.2, 0, 3], ['desks', 1.1, 3.6, 0, 5], ['plant', -8.3, 3.6]] },
    { code: '267', name: 'Res Studio', kind: 'studio', rects: [[-10.1, 142.1, 19.2, 157.4]], doors: [[15.7, 142.1, 'z', 4]], links: [[12.1, 130.9, 19.2, 142.1]], set: [['work', -1.3, 149.2, 90], ['work', 6.7, 149.2, 90], ['easel', -7.8, 144.5, 45], ['plant', -8.1, 155.7]] },
    { code: '251', name: 'Res Study', kind: 'study', rects: [[203.9, -10.3, 220.3, 12.3]], doors: [[214.2, 12.3, 'z', 11]], set: [['table', 216.2, 7.2, 0, 4], ['plant', 218.5, -8.2], ['screen', 204.5, -2.1, 90]] },
    { code: '250', name: 'Lobby', kind: 'lobby', rects: [[198.8, 12.3, 223.9, 39.4]], doors: [[198.6, 17.9, 'x', 4]], set: [['round', 213.7, 16.9, 0, 4], ['sofaset', 211.2, 30.1, 90, 2], ['plant', 221.7, 37.6], ['bench', 201, 37.6, 180]] },
    { code: '275', name: 'Vestibule', kind: 'foyer', rects: [[189.8, 20.3, 198.4, 39.8]], set: [['elevator', 189.7, 25.9, 90], ['elevator', 189.7, 34.3, 90]] },
    { code: '256', name: 'Laundry', kind: 'laundry', rects: [[157.7, 22.6, 166.7, 41.1]], doors: [[159.7, 22.6, 'z', 3.5]], set: [['washer', 165.2, 26.4, -90, 3], ['washer', 165.2, 35.2, -90, 4], ['folding', 159.9, 39.9, 180]] },
    { code: '273', name: 'Res Study', kind: 'study', rects: [[191.5, 142.1, 223.4, 160.4]], doors: [[195.4, 142.1, 'z', 6]], links: [[191.5, 132.6, 198.4, 142.1]], set: [['table', 198.9, 154.3, 90, 4], ['table', 207.6, 154.3, 90, 4], ['table', 216.2, 154.3, 90, 4], ['desks', 213.2, 144.1, 180, 4]] },
    { code: '2S4', name: 'Stairwell', kind: 'stair', rects: [[191.8, -12.7, 203.2, 12.1]], doors: [[194.4, 12.1, 'z', 3]] },
    { code: '2S5', name: 'Stairwell', kind: 'stair', rects: [[19.7, 133.3, 31.6, 160.1]], doors: [[20.8, 136.2, 'x', 3]] },
    { code: '2E2', name: 'Elevator', kind: 'elevator', rects: [[180.8, 20.4, 189.4, 39.8]] },
    { code: '2x', name: 'Utility rooms', kind: 'closed', rects: [[167, 22.6, 180.4, 39.4], [21.9, 22.6, 32.5, 39.4], [21.9, 108.2, 32.5, 126], [179.6, 108.2, 191.8, 126]] },
  ],
  'surf-3': [
    { code: '359', name: 'Res Lab', kind: 'lab', rects: [[-10.1, -10, 18.4, 5.6]], doors: [[15.2, 5.6, 'z', 5]], links: [[12.1, 5.6, 18.4, 17.6]], set: [['round', -5.2, -5.1, 0, 3], ['desks', 1.1, 3.7, 0, 5], ['plant', -8.2, 3.7]] },
    { code: '367', name: 'Res Studio', kind: 'studio', rects: [[-10.1, 142.2, 19.3, 157.4]], doors: [[15.7, 142.2, 'z', 4]], links: [[12.1, 131, 19.3, 142.2]], set: [['work', -1.3, 149.3, 90], ['work', 6.7, 149.3, 90], ['easel', -7.7, 144.5, 45], ['plant', -8.1, 155.7]] },
    { code: '351', name: 'Res Lounge', kind: 'lounge', rects: [[203.9, -10.2, 220.3, 12.4]], doors: [[214.2, 12.4, 'z', 11]], set: [['sofaset', 214.2, -2.1, 0, 2], ['screen', 204.6, -2.1, 90], ['plant', 218.5, -8.2]] },
    { code: '350', name: 'Res Study', kind: 'study', rects: [[198.8, 12.4, 223.9, 39.5]], doors: [[198.6, 18, 'x', 4]], set: [['round', 218.5, 17.4, 0, 4], ['sofaset', 206.4, 29.7, 90, 2], ['round', 218.5, 33.6, 0, 4], ['plant', 201, 37.6]] },
    { code: '375', name: 'Vestibule', kind: 'foyer', rects: [[189.8, 20.3, 198.5, 39.8]], set: [['elevator', 189.5, 25.9, 90], ['elevator', 189.5, 34.4, 90]] },
    { code: '356', name: 'Laundry', kind: 'laundry', rects: [[157.7, 22.7, 166.7, 41.2]], doors: [[159.8, 22.7, 'z', 3.5]], set: [['washer', 165.2, 26.4, -90, 3], ['washer', 165.2, 35.3, -90, 4], ['folding', 159.9, 40, 180]] },
    { code: '373', name: 'Res Study', kind: 'study', rects: [[191.5, 142.2, 223.4, 160.5]], doors: [[195.4, 142.2, 'z', 6]], links: [[191.5, 132.7, 198.5, 142.2]], set: [['table', 199, 154.4, 90, 4], ['table', 207.6, 154.4, 90, 4], ['table', 216.3, 154.4, 90, 4], ['desks', 213.2, 144.2, 180, 4]] },
    { code: '3S4', name: 'Stairwell', kind: 'stair', rects: [[191.8, -12.6, 203.2, 12.2]], doors: [[194.4, 12.2, 'z', 3]] },
    { code: '3S5', name: 'Stairwell', kind: 'stair', rects: [[19.8, 133.3, 31.6, 160.2]], doors: [[20.8, 136.2, 'x', 3]] },
    { code: '3E2', name: 'Elevator', kind: 'elevator', rects: [[180.8, 20.5, 189.5, 39.8]] },
    { code: '3x', name: 'Utility rooms', kind: 'closed', rects: [[167.1, 22.7, 180.5, 39.5], [22, 22.7, 32.5, 39.5], [22, 108.2, 32.5, 126.1], [179.6, 108.2, 191.8, 126.1]] },
  ],
  'surf-4': [
    { code: '459', name: 'Res Lab', kind: 'lab', rects: [[-10.3, -9.9, 18.2, 5.7]], doors: [[15, 5.7, 'z', 5]], links: [[11.9, 5.7, 18.2, 17.7]], set: [['round', -5.4, -5, 0, 3], ['desks', 0.9, 3.8, 0, 5], ['plant', -8.4, 3.8]] },
    { code: '467', name: 'Res Studio', kind: 'studio', rects: [[-10.3, 142.3, 19.1, 157.6]], doors: [[15.5, 142.3, 'z', 4]], links: [[11.9, 131.1, 19.1, 142.3]], set: [['work', -1.5, 149.4, 90], ['work', 6.5, 149.4, 90], ['easel', -7.9, 144.7, 45], ['plant', -8.2, 155.9]] },
    { code: '451', name: 'Res Lounge', kind: 'lounge', rects: [[203.7, -10.1, 220.2, 12.5]], doors: [[214.1, 12.5, 'z', 11]], set: [['sofaset', 214.1, -1.9, 0, 2], ['screen', 204.4, -1.9, 90], ['plant', 218.3, -8.1]] },
    { code: '450', name: 'Res Study', kind: 'study', rects: [[198.6, 12.5, 223.7, 39.6]], doors: [[198.4, 18.1, 'x', 4]], set: [['round', 218.3, 17.6, 0, 4], ['sofaset', 206.3, 29.8, 90, 2], ['round', 218.3, 33.7, 0, 4], ['plant', 200.8, 37.8]] },
    { code: '475', name: 'Vestibule', kind: 'foyer', rects: [[189.6, 20.5, 198.3, 40]], set: [['elevator', 189.3, 26.1, 90], ['elevator', 189.3, 34.5, 90]] },
    { code: '456', name: 'Laundry', kind: 'laundry', rects: [[157.5, 22.8, 166.5, 41.3]], doors: [[159.6, 22.8, 'z', 3.5]], set: [['washer', 165, 26.6, -90, 3], ['washer', 165, 35.4, -90, 4], ['folding', 159.8, 40.1, 180]] },
    { code: '473', name: 'Res Study', kind: 'study', rects: [[191.3, 142.3, 223.2, 160.6]], doors: [[195.2, 142.3, 'z', 6]], links: [[191.3, 132.8, 198.3, 142.3]], set: [['table', 198.8, 154.5, 90, 4], ['table', 207.4, 154.5, 90, 4], ['table', 216.1, 154.5, 90, 4], ['desks', 213, 144.3, 180, 4]] },
    { code: '4S4', name: 'Stairwell', kind: 'stair', rects: [[191.7, -12.5, 203, 12.3]], doors: [[194.2, 12.3, 'z', 3]] },
    { code: '4S5', name: 'Stairwell', kind: 'stair', rects: [[19.6, 133.5, 31.5, 160.3]], doors: [[20.6, 136.4, 'x', 3]] },
    { code: '4E2', name: 'Elevator', kind: 'elevator', rects: [[180.6, 20.6, 189.3, 40]] },
    { code: '4x', name: 'Utility rooms', kind: 'closed', rects: [[166.9, 22.8, 180.3, 39.6], [21.8, 22.8, 32.3, 39.6], [21.8, 108.4, 32.3, 126.2], [179.4, 108.4, 191.7, 126.2]] },
  ],
  'sail-1': [
    { code: '101', name: 'Lobby', kind: 'lobby', rects: [[-15.2, 19.1, 18.9, 57.4]], doors: [[18.9, 28.8, 'x', 6], [-15.2, 39, 'x', 6, 'out']], set: [['sofaset', -6.3, 49.6, 0, 2], ['sofaset', 6.6, 49.6, 0, 2], ['round', 13.1, 37.5, 0, 4], ['reception', 2.2, 29.8, 0], ['plant', -12.8, 55], ['plant', 16.3, 55], ['mat', -12.8, 39, 90]] },
    { code: '102', name: 'Conference', kind: 'meeting', rects: [[-11.6, -2.2, 8, 19.1]], doors: [[5.1, 19.1, 'z', 4]], set: [['oval', -1.7, 6, 90, 10], ['screen', -10.6, 7.9, 90], ['plant', -9.4, -0.1]] },
    { code: '108', name: 'Vending', kind: 'vending', rects: [[32.8, -6.6, 44.1, 7.2]], doors: [[41.5, 7.2, 'z', 5]], links: [[39.3, 7.2, 44.1, 27.3]], set: [['vend', 37.4, -4.9, 0, 3]] },
    { code: '100', name: 'Elevator lobby', kind: 'foyer', rects: [[39.8, 30.2, 50.7, 49.6]], doors: [[45.4, 32.7, 'z', 6]], set: [['elevator', 39.5, 35.1, 90], ['elevator', 39.5, 44.3, 90], ['bench', 48.8, 45.5, -90]] },
    { code: '114', name: 'Meeting Room', kind: 'meeting', rects: [[112.8, -2.2, 146.7, 22.5]], doors: [[130, 23.5, 'z', 6], [127.3, -2.2, 'z', 6, 'out']], set: [['oval', 129.7, 7.5, 90, 14], ['screen', 114, 7.9, 90], ['plant', 144.3, 0.2], ['plant', 115.2, 0.2]] },
    { code: '118', name: 'Res Study', kind: 'study', rects: [[260.4, -2.2, 282.5, 11.6]], doors: [[260.4, 7, 'x', 6]], links: [[251.9, 2.6, 260.4, 29.8]], set: [['table', 272.5, 7, 90, 8], ['plant', 280, -0.1]] },
    { code: '121', name: 'Lobby', kind: 'lobby', rects: [[252.9, 47.9, 277.4, 80.7]], doors: [[252.9, 63.7, 'x', 14], [277.4, 61.8, 'x', 6, 'out']], set: [['round', 262.8, 52.3, 0, 4], ['round', 272.5, 52.3, 0, 3], ['sofaset', 260.4, 75.3, 0, 2], ['sofaset', 271.3, 75.3, 0, 2], ['mat', 275.2, 61.8, 90], ['plant', 274.9, 78.2]] },
    { code: '122', name: 'Res Study', kind: 'study', rects: [[255.5, 105.4, 281.7, 115.1]], doors: [[255.5, 112.7, 'x', 5], [281.7, 108.8, 'x', 3.5, 'out']], links: [[251.9, 105.4, 255.5, 115.1]], set: [['table', 270.1, 110.2, 90, 8]] },
    { code: '123', name: 'Res Studio', kind: 'studio', rects: [[261.6, 149.8, 279.8, 160.2]], doors: [[261.6, 151.5, 'x', 4]], links: [[251.9, 149, 261.6, 153.9]], set: [['work', 272.5, 155.3, 90], ['easel', 277.6, 158.2, 200]] },
    { code: '1S1', name: 'Stairwell', kind: 'stair', rects: [[19.4, 30.2, 29.8, 53]], doors: [[28.1, 30.2, 'z', 3]] },
    { code: '1S2', name: 'Stairwell', kind: 'stair', rects: [[237.8, 154.9, 262.6, 167.9]], doors: [[258.7, 154.9, 'z', 3]] },
    { code: '1S3', name: 'Stairwell', kind: 'stair', rects: [[52.4, 144.7, 79.3, 154.1]], doors: [[55.5, 144.7, 'z', 3]] },
    { code: '1E1', name: 'Elevator', kind: 'elevator', rects: [[30.3, 30.2, 39.3, 49.2]] },
    { code: 'x', name: 'Staff and utility rooms', kind: 'closed', rects: [[8, -6.6, 32.3, 19.1], [21.4, 19.6, 38.8, 23], [19.2, 54, 50.7, 101.5], [19.2, 144.2, 51.7, 169.6], [53.6, 155.3, 107.2, 169.2], [52.1, 31.7, 152, 92.3]] },
    { code: 'deck', name: 'Parking, level 1', kind: 'parking', rects: [[79.8, 93.3, 244.6, 152.9], [52.1, 102, 79.8, 143.7]] },
    { code: 'drive', name: 'Garage entrance', kind: 'drive', rects: [[19.2, 102, 52.1, 143.7]] },
    { code: 'bikes', name: 'Bike parking', kind: 'bikes', rects: [[108.1, 157.8, 236.4, 169.2]] },
  ],
  'sail-2': [
    { code: '206', name: 'Res Study', kind: 'study', rects: [[-12.1, -2.5, 8.5, 19.1]], doors: [[0.3, 19.1, 'z', 4]], links: [[-14.6, 19.1, 2.5, 24.5]], set: [['table', -2.2, 7.5, 0, 8], ['round', 2.9, 1.6, 0, 3], ['plant', -10.4, -0.4], ['screen', -1.9, -1.8, 0]] },
    { code: '200', name: 'Elevator lobby', kind: 'foyer', rects: [[39, 30.1, 50.9, 49.6]], doors: [[50.9, 40.1, 'x', 4]], set: [['elevator', 39, 35.5, 90], ['elevator', 39, 44.4, 90]] },
    { code: '202', name: 'Laundry', kind: 'laundry', rects: [[19.5, 55.9, 37.3, 66.9]], doors: [[40.5, 61, 'x', 3.5]], set: [['washer', 24.9, 65.7, 180, 5], ['washer', 28.7, 56.8, 0, 3], ['folding', 21.2, 61, 90]] },
    { code: '218', name: 'Res Lab', kind: 'lab', rects: [[255.7, -2.5, 278.6, 11.8]], doors: [[255.7, 5.8, 'x', 5]], links: [[248.6, 1.9, 255.7, 24.5]], set: [['desks', 264.2, 10.1, 0, 4], ['round', 272.7, 1.6, 0, 3]] },
    { code: '223', name: 'Res Studio', kind: 'studio', rects: [[262.2, 149.7, 278.6, 165.4]], doors: [[262.2, 151.8, 'x', 4]], links: [[246, 150.1, 262.2, 156]], set: [['work', 271.8, 156, 90], ['easel', 276.4, 163.2, 215], ['plant', 276.8, 151.6]] },
    { code: '2S1', name: 'Stairwell', kind: 'stair', rects: [[19.5, 30.4, 30.5, 52.5]], doors: [[28.3, 30.4, 'z', 3]] },
    { code: '2S2', name: 'Stairwell', kind: 'stair', rects: [[236.5, 156.7, 262.2, 168.2]], doors: [[258.8, 156.7, 'z', 3]] },
    { code: '2S3', name: 'Stairwell', kind: 'stair', rects: [[51.7, 143.8, 79.7, 154.3]], doors: [[51.7, 151.6, 'x', 3]] },
    { code: '2E1', name: 'Elevator', kind: 'elevator', rects: [[30.5, 30.4, 38.8, 49.5]] },
    { code: 'deck', name: 'Parking, level 2', kind: 'parking', rects: [[51.7, 31.3, 245.5, 143.3], [80.1, 143.3, 236, 154]] },
  ],
  'sail-3': [
    { code: '306', name: 'Res Study', kind: 'study', rects: [[-12.1, -2.5, 8.5, 19.1]], doors: [[0.3, 19.1, 'z', 4]], links: [[-14.6, 19.1, 2.5, 24.5]], set: [['table', -2.2, 7.6, 0, 8], ['round', 2.9, 1.6, 0, 3], ['plant', -10.4, -0.4], ['screen', -1.9, -1.8, 0]] },
    { code: '300', name: 'Elevator lobby', kind: 'foyer', rects: [[39, 30.1, 50.9, 49.6]], doors: [[50.9, 40.1, 'x', 4]], set: [['elevator', 39, 35.6, 90], ['elevator', 39, 44.4, 90]] },
    { code: 'x', name: 'Utility rooms', kind: 'closed', rects: [[19.5, 53, 44.1, 67]] },
    { code: '318', name: 'Res Lab', kind: 'lab', rects: [[255.7, -2.5, 278.6, 11.8]], doors: [[255.7, 5.9, 'x', 5]], links: [[248.6, 2, 255.7, 24.5]], set: [['desks', 264.2, 10.1, 0, 4], ['round', 272.7, 1.6, 0, 3]] },
    { code: '323', name: 'Res Studio', kind: 'studio', rects: [[262.2, 149.8, 278.6, 165.4]], doors: [[262.2, 151.8, 'x', 4]], links: [[246, 150.1, 262.2, 156]], set: [['work', 271.8, 156, 90], ['easel', 276.4, 163.2, 215], ['plant', 276.7, 151.6]] },
    { code: '3S1', name: 'Stairwell', kind: 'stair', rects: [[19.5, 30.5, 30.5, 52.5]], doors: [[28.3, 30.5, 'z', 3]] },
    { code: '3S2', name: 'Stairwell', kind: 'stair', rects: [[236.5, 156.7, 262.2, 168.3]], doors: [[258.8, 156.7, 'z', 3]] },
    { code: '3S3', name: 'Stairwell', kind: 'stair', rects: [[51.7, 143.8, 79.7, 154.3]], doors: [[51.7, 151.6, 'x', 3]] },
    { code: '3E1', name: 'Elevator', kind: 'elevator', rects: [[30.5, 30.5, 38.8, 49.5]] },
    { code: 'deck', name: 'Parking, level 3', kind: 'parking', rects: [[51.7, 31.3, 245.5, 143.3], [80.1, 143.3, 236, 154]] },
  ],
  'sail-4': [
    { code: '406', name: 'Res Study', kind: 'study', rects: [[-12, -2.4, 8.5, 19.1]], doors: [[0.4, 19.1, 'z', 4]], links: [[-14.6, 19.1, 2.6, 24.6]], set: [['table', -2.2, 7.6, 0, 8], ['round', 2.9, 1.7, 0, 3], ['plant', -10.3, -0.4], ['screen', -1.8, -1.7, 0]] },
    { code: '400', name: 'Elevator lobby', kind: 'foyer', rects: [[39, 30.2, 50.9, 49.7]], doors: [[50.9, 40.2, 'x', 4]], set: [['elevator', 39, 35.6, 90], ['elevator', 39, 44.4, 90]] },
    { code: '402', name: 'Laundry', kind: 'laundry', rects: [[19.5, 56, 37.4, 67]], doors: [[40.6, 61, 'x', 3.5]], set: [['washer', 25, 65.8, 180, 5], ['washer', 28.7, 56.8, 0, 3], ['folding', 21.2, 61, 90]] },
    { code: '418', name: 'Res Lab', kind: 'lab', rects: [[255.8, -2.4, 278.7, 11.8]], doors: [[255.8, 5.9, 'x', 5]], links: [[248.6, 2, 255.8, 24.6]], set: [['desks', 264.2, 10.1, 0, 4], ['round', 272.7, 1.7, 0, 3]] },
    { code: '423', name: 'Res Studio', kind: 'studio', rects: [[262.2, 149.8, 278.7, 165.4]], doors: [[262.2, 151.8, 'x', 4]], links: [[246.1, 150.1, 262.2, 156.1]], set: [['work', 271.9, 156.1, 90], ['easel', 276.5, 163.2, 215], ['plant', 276.8, 151.7]] },
    { code: '4S1', name: 'Stairwell', kind: 'stair', rects: [[19.5, 30.5, 30.6, 52.6]], doors: [[28.4, 30.5, 'z', 3]] },
    { code: '4S2', name: 'Stairwell', kind: 'stair', rects: [[236.6, 156.8, 262.2, 168.3]], doors: [[258.8, 156.8, 'z', 3]] },
    { code: '4S3', name: 'Stairwell', kind: 'stair', rects: [[51.8, 143.9, 79.8, 154.4]], doors: [[51.8, 151.7, 'x', 3]] },
    { code: '4E1', name: 'Elevator', kind: 'elevator', rects: [[30.6, 30.5, 38.9, 49.5]] },
    { code: 'deck', name: 'Parking, level 4', kind: 'parking', rects: [[51.8, 31.3, 245.6, 143.3], [80.1, 143.3, 236.1, 154]] },
  ],
  'sail-5': [
    { code: '506', name: 'Res Study', kind: 'study', rects: [[19.2, 5, 44.1, 17], [19.2, 17, 37, 30.4]], doors: [[37, 26.9, 'x', 6]], set: [['table', 27.5, 16, 0, 8], ['round', 24.3, 8.2, 0, 2], ['round', 32.8, 8.2, 0, 2], ['plant', 21.1, 28.2]] },
    { code: '500', name: 'Elevator lobby', kind: 'foyer', rects: [[39.2, 30.4, 50.9, 49.8]], doors: [[50.9, 40.3, 'x', 4]], set: [['elevator', 39.2, 35.7, 90], ['elevator', 39.2, 44.5, 90]] },
    { code: '518', name: 'Res Lab', kind: 'lab', rects: [[249.5, 5, 273.2, 10.9]], doors: [[252, 10.9, 'z', 4]], links: [[249.5, 10.9, 254.6, 23.1]], set: [['desks', 263.6, 9.5, 0, 3]] },
    { code: '520', name: 'Res Study', kind: 'study', rects: [[19.2, 158, 44.1, 169.4]], doors: [[44.1, 165.7, 'x', 5]], links: [[44.1, 157.2, 51.6, 169.4]], set: [['desks', 30.2, 159.9, 180, 4], ['table', 31.9, 166.7, 90, 4]] },
    { code: '523', name: 'Res Studio', kind: 'studio', rects: [[262, 150.1, 273.2, 162.6]], doors: [[262, 151.4, 'x', 3.5]], links: [[246.1, 149.7, 262, 155.5]], set: [['work', 269.2, 159, 90]] },
    { code: '5S1', name: 'Stairwell', kind: 'stair', rects: [[19.5, 30.8, 30.9, 52.5]], doors: [[22.3, 30.8, 'z', 3]] },
    { code: '5S2', name: 'Stairwell', kind: 'stair', rects: [[236.6, 156, 261.7, 162.3]], doors: [[259, 156, 'z', 3]] },
    { code: '5S3', name: 'Stairwell', kind: 'stair', rects: [[51.6, 143.6, 79.4, 154.5]], doors: [[51.6, 151.8, 'x', 3]] },
    { code: '5E1', name: 'Elevator', kind: 'elevator', rects: [[30.9, 30.8, 39.1, 49.6]] },
    { code: 'x', name: 'Utility rooms', kind: 'closed', rects: [[19.5, 52.8, 44.1, 67.2]] },
    { code: 'deck', name: 'Parking, level 5', kind: 'parking', rects: [[51.8, 31.4, 245.6, 143.4], [80.1, 143.4, 236.1, 154.1]] },
  ],
};
