(function (root) {
"use strict";
/*
 * The studios of the laboratory (floor «Дизайн»): everything that is drawn there, pixel by pixel.
 *  - the lists: what the player can choose, [name, price in hryvnias, ...];
 *  - FlatCoin: a coin of flat metal or its hologram, 64 x 64 pixels;
 *  - Painter: the painted video card (117 x 66 with its light, both sides), the coin with its letters, and the small pictures of the menu.
 * It keeps nothing about the player: `data()` gives the colours and the drawings the player has made.
 */
const PAL = { r: '#FF4FA8', y: '#FBBF24', c: '#3FE0FF', g: '#4ADE80', v: '#8B6CFF', w: '#FFFFFF', k: '#1A1442', o: '#FF7E5C', b: '#2F6BFF', e: '#92400E', p: '#FFB3DA', m: '#7C86B8', L: '#46FAFF',
  R: '#B8237A', T: '#FF4A4A', X: '#A81C3C', Y: '#FFF0A8', E: '#C9770F', C: '#1689B8', A: '#B8F4FF', G: '#1C8A58', V: '#5B3FC4', U: '#C4B1FF', S: '#C9D2F0', N: '#4A4F80', K: '#0C0822', B: '#1E3FAE', f: '#FFD9B8', O: '#FF9B2E', D: '#5C2A12' };
const INKS = [['r', 'Рожевий'], ['o', 'Кораловий'], ['y', 'Жовтий'], ['g', 'Зелений'], ['c', 'Блакитний'], ['b', 'Синій'], ['v', 'Фіолетовий'], ['p', 'Світло-рожевий'], ['w', 'Білий'], ['m', 'Сірий'], ['k', 'Темний'], ['.', 'Гумка']];
// [name, price, picture, the next pictures of a live one ...]; "|" ends a row.
const STICKERS = {
  star: ['Зірка', 0, '....yy....|....yy....|...yyyy...|yyyyyyyyyy|.yyywwyyy.|..yywwyy..|..yyyyyy..|.yyyyyyyy.|.yyy..yyy.|yy......yy'],
  heart: ['Серце', 0, '.rr...rr.|rrrr.rrrr|rwwrrrrrr|rwrrrrrrr|rrrrrrrrr|.rrrrrrr.|..rrrrr..|...rrr...|....r....'],
  bolt: ['Розряд', 0, '....cccc|...cccc.|..cccc..|.cccccc.|...ccc..|..ccc...|.ccc....|.cc.....|.c......'],
  skull: ['Череп', 0, '..wwwwww..|.wwwwwwww.|wwwwwwwwww|wkkwwwwkkw|wkkwwwwkkw|wwwwkkwwww|.wwwwwwww.|..wkwwkw..|..wwwwww..'],
  flame: ['Вогонь', 0, '....o.....|...oo..o..|..ooo.oo..|.ooooooo..|.ooyyooooo|ooyyyyoooo|ooyywyyooo|ooyywwyyoo|.ooywwyoo.|..oooooo..'],
  cat: ['Кіт', 0, 'vv......vv|vvv....vvv|vvvvvvvvvv|vgkvvvvgkv|vvvvvvvvvv|vvvvrrvvvv|vvvkvvkvvv|.vvvkkvvv.|..vvvvvv..'],
  ghost: ['Привид', 25000, '.....wwww.....|...wwwwwwww...|..wwwwwwwwwS..|.wwwwwwwwwwSS.|.wwkkwwwkkwSS.|.wwkAwwwkAwSS.|.wwkkwwwkkwSS.|wwppwwwwwppwSS|wwwwwkkwwwwwSS|wwwwwkkwwwwwSS|wwwwwwwwwwwwSS|wwwwwwwwwwwSSS|wwwSwwwSwwSSSS|ww..Sww..SS.SS|w....w....S..S',
    '.....wwww.....|...wwwwwwww...|..wwwwwwwwwS..|.wwwwwwwwwwSS.|.wwwwwwwwwwSS.|.wwkkwwwkkwSS.|.wwwwwwwwwwSS.|wwppwwwwwppwSS|wwwwwkkwwwwwSS|wwwwwkkwwwwwSS|wwwwwwwwwwwwSS|wwwwwwwwwwwSSS|wwwwSwwSwwwSSS|.ww.SwwS.SS.SS|..w..ww..S...S'],
  rose: ['Троянда', 30000, '....TTTT....|..TTooTTTX..|.TToTTTToTX.|.TTTTXXTToX.|TTTTXToXTTXX|TXTTTXXTTTXX|TXXTTTTTTXXX|.XXXTTTXXXX.|..XXXXXXXX..|...GgGgGG...|.....gG.....|.gg..gG.gg..|ggGg.gGgGgg.|.gGGggGGGG..|...GggG.....|.....gG.....|.....gG.....'],
  rocket: ['Ракета', 35000, '......ww......|.....wwSS.....|....wwwSSm....|....wwwSSm....|...wwwwSSSm...|...wwcccSSm...|...wcAwccSm...|...wcAcccSm...|...wwcccSSm...|...wwwwSSSm...|..TwwwwSSSmX..|.TTwwwwSSSmXX.|TTTwwwwSSSmXXX|TT.wwwwSSSm.XX|T...NNNNNN...X|.....OyyO.....|.....OYYO.....|......yy......',
    '......ww......|.....wwSS.....|....wwwSSm....|....wwwSSm....|...wwwwSSSm...|...wwcccSSm...|...wcAwccSm...|...wcAcccSm...|...wwcccSSm...|...wwwwSSSm...|..TwwwwSSSmX..|.TTwwwwSSSmXX.|TTTwwwwSSSmXXX|TT.wwwwSSSm.XX|T...NNNNNN...X|....OyYYyO....|.....OyyO.....|.....O..O.....'],
  crown: ['Корона', 40000, '........Tw.......|........TT.......|c......yYYy.....c|cc.....yYYy....cc|yy....yYYyyE...yy|yYy...yYyyyE..yyE|yYyy.yYYyyyyE.yyE|yYyyyYYyyyyyyyyyE|yYyyyYyyyyyyyyyyE|yYyyyyyyyyyyyyyyE|EyyyyyyyyyyyyyyyE|eEEEEEEEEEEEEEEEe|yTTyyccyyTTyyccyy|yTXyycCyyTXyycCyy|eEEEEEEEEEEEEEEEe'],
  hodl: ['HODL', 40000, '.rrrrrrrrrrrrrrrrrrrrrrr.|rKKKKKKKKKKKKKKKKKKKKKKKr|rKKcKKcKKccKKcccKKcKKKKKr|rKKcKKcKcKKcKcKKcKcKKKKKr|rKKccccKcKKcKcKKcKcKKKKKr|rKKcKKcKcKKcKcKKcKcKKKKKr|rKKcKKcKKccKKcccKKccccKKr|rKKKKKKKKKKKKKKKKKKKKKKKr|.rrrrrrrrrrrrrrrrrrrrrrr.',
    '.RRRRRRRRRRRRRRRRRRRRRRR.|RKKKKKKKKKKKKKKKKKKKKKKKR|RKKwKKwKKwwKKwwwKKCKKKKKR|RKKwKKwKwKKwKwKKwKCKKKKKR|RKKwwwwKwKKwKwKKwKCKKKKKR|RKKwKKwKwKKwKwKKwKCKKKKKR|RKKwKKwKKwwKKwwwKKCCCCKKR|RKKKKKKKKKKKKKKKKKKKKKKKR|.RRRRRRRRRRRRRRRRRRRRRRR.'],
  gem: ['Кристал', 50000, '...AwwwAcccc...|..AwwwAcccccc..|.AwwwAcccccccC.|AwwwAcccccccCCC|CCCCCCCCCCCCCCC|.cwAcccccccCCB.|..cwAcccccCCB..|...cwAcccCCB...|....cwAccCB....|.....cwAcC.....|......cwC......|.......c.......'],
  bull: ['Бик', 50000, 'SS..............SS|wS..............Sw|wSS............SSw|.wSSS..eeee..SSSw.|..wwSSeeeeeeSSww..|...wwEeeeeeeeww...|DDeeeEEeeeeeeeeeDD|.DDeeeEEeeeeeeeDD.|...DeTTDeeDTTeD...|...DeTYTeeTYTeD...|...DeeTTeeTTeeD...|....DeeeEEeeeD....|....DeeffffeeD....|.....ffffffff.....|.....fDffffDf.....|.....fffyyfff.....|......fy..yf......|.......yyyy.......'],
  bear: ['Ведмідь', 50000, '.NNN........NNN.|NmmNN......NNmmN|NmpmNNNNNNNNmpmN|NNmNmmmmmmmmNmNN|.NNmmmmmmmmmmNN.|.NmmmSmmmmSmmmN.|NmmTTmmmmmmTTmmN|NmmTYTmmmmTYTmmN|NmmmTTmmmmTTmmmN|NmmmmSSSSSSmmmmN|NmmmSSkkkkSSmmmN|NNmmSSkkkkSSmmNN|.NmmSSSkkSSSmmN.|.NNmSwkkkkwSmNN.|..NNmSwXXwSmNN..|...NNmSSSSmNN...|.....NNNNNN.....'],
  katana: ['Катана', 55000, '................wS|...............wSm|..............wSm.|.............wSm..|............wSm...|...........wSm....|..........wSm.....|.........wSm......|........wSm.......|.......wSm........|......wSm.........|..yy.wSm..........|..yEySm...........|...yEy............|..TXyEy...........|.TKX.yy...........|TKX...............|KX................',
    '................wS|...............wSm|..............wSm.|.............wSm..|............wSm...|.........w.wSm....|.........wwSm.....|.......wwwwwww....|........wwm.......|.......wSmw.......|......wSm.........|..yy.wSm..........|..yEySm...........|...yEy............|..TXyEy...........|.TKX.yy...........|TKX...............|KX................'],
  astro: ['Космонавт', 60000, '.....wwwwww.....|...wwwwwwwwSS...|..wwwwwwwwwwSS..|.wwwNNNNNNNNwSS.|.wwNBBBBBBBBNSS.|wwNBBAABBBvvBNSS|wwNBAwBBBvrvBNSS|TwNBABBBBBvvBNST|TwNBBBBBBBBBBNST|wwNBBBBwBBBBBNSS|wwNBBBBBBBBwBNSS|.wwNBBBBBBBBNSS.|.wwwNNNNNNNNwSS.|..wwwwwwwwwwSS..|...mmSSSSSSmm...|..cTmmmmmmmmyc..'],
  eye: ['Око', 65000, '.......yyy.......|....yyyYYYyyy....|..yyYwwvvvwwYyy..|.yYwwwvUUUvwwwYy.|yYwwwvUkkkUvwwwYy|yYwwwvUkwkUvwwwYy|.yYwwvUkkkUvwwYy.|..yyYwwvUUvwYyy..|....yyyYYYyyy....|......TyyyT......|.......TTT.......|........T........',
    '.......yyy.......|....yyyyyyyyy....|..yyVVVVVVVVVyy..|.yVVVVVVVVVVVVVy.|yYVVVVVVVVVVVVVYy|yYwwwvUkwkUvwwwYy|.yYwwvUkkkUvwwYy.|..yyYwwvUUvwYyy..|....yyyYYYyyy....|......TyyyT......|.......TTT.......|........T........'],
  ufo: ['НЛО', 70000, '.......AAAA.......|.....AAwwcccC.....|....AwwggcccCC....|....AwgkgkccCC....|...SSSSSSSSSSSS...|.SSwwwwwwSSSSSmmm.|SSwwSSSSSSSSSSmmmN|NTTmyymggmyymTTmNN|..NNNNNNNNNNNNNN..|.....YYYYYYYY.....|.....YyyyyyyY.....|....YYyyyyyyYY....|....YyyyyyyyyY....|...YYyyyyyyyyYY...|...YyyyyyyyyyyY...',
    '.......AAAA.......|.....AAwwcccC.....|....AwwggcccCC....|....AwgkgkccCC....|...SSSSSSSSSSSS...|.SSwwwwwwSSSSSmmm.|SSwwSSSSSSSSSSmmmN|NyymTTmyymTTmyymNN|..NNNNNNNNNNNNNN..|......YYYYYY......|......YyyyyY......|.....Y.yyyy.Y.....|.....Yyy..yyY.....|....Y.yyyyyy.Y....|....Yyy.yy.yyY....'],
  chest: ['Скарб', 80000, '.......w........|..c...www...y...|.ccc..ywy..yYy..|..yYYyyYyyyYYyy.|.yYyyyYyyyyyyyyE|eeeeeeeeeeeeeeee|eOOOOOyyyyOOOOOD|eOeeeeyKKyeeeeOD|yyyyyyyKKyyyyyyy|eOeeeeyyyyeeeeOD|eOeeeeeeeeeeeeOD|eOeeeeeeeeeeeeOD|yyyyyyyyyyyyyyyy|DDDDDDDDDDDDDDDD',
    '................|..c....w....y...|.cwc..yYy..ywy..|..yYYyyYyywYYyy.|.yYwyyYyyyyyyyyE|eeeeeeeeeeeeeeee|eOOOOOyyyyOOOOOD|eOeeeeyKKyeeeeOD|yyyyyyyKKyyyyyyy|eOeeeeyyyyeeeeOD|eOeeeeeeeeeeeeOD|eOeeeeeeeeeeeeOD|yyyyyyyyyyyyyyyy|DDDDDDDDDDDDDDDD'],
  inferno: ['Вогняний череп', 100000, '.......O........|...O...OO...O...|...OO.OOO..OO...|..OOO.OyO.OOyO..|..OyOOOyyOOyyO..|.OOyyOyYyOyYyOO.|.OyyYyYYYyYYyyO.|.OyYwwwwwwwwYyO.|OOywwwwwwwwwwyOO|OyYwKKKwwKKKwYyO|OyYwKTKwwKTKwYyO|OOywKKKwwKKKwyOO|.OywwwwKKwwwwyO.|..OywwwwwwwwyO..|...OwKwKwKwwO...|....wSwSwSww....|.....SwSwSS.....',
    '...O.......O....|...OO..O...OO...|.O..OO.OO.OOO...|.OO.OyOOyOOyO.O.|.OyOOyyOyyOyyOO.|.OyyOyYyyYyYyyO.|OOyyYYYyYYYYyyO.|.OyYwwwwwwwwYyOO|OOywwwwwwwwwwyO.|OyYwKKKwwKKKwYyO|OyYwKTKwwKTKwYyO|.OywKKKwwKKKwyOO|.OywwwwKKwwwwyO.|..OywwwwwwwwyO..|...OwKwKwKwwO...|....wSwSwSww....|.....SwSwSS.....'],
  dragon: ['Дракон', 120000, 'Y...................|YY....Y.............|.YYY..YYY...........|..YEYgggYEgg........|G...ggggggggGG......|GG.gggggggggggG.....|.GgggGGGGgggggggG...|..ggggKYTGgggggggGG.|G.ggggKYTgggggggKgG.|GGgggggYYgggggggggG.|.GggGgggggggggggggG.|..ggGggwXwXwXwXwXw..|G.gGggXXXXXXXXXXXX..|GGggGggwXwXwXwXwX...|.GgggGggggggggggG...|..gYYgGGGGGGGGGG....|..gyYgG.............|.GgyYygG............|.ggYYygG............',
    'Y...................|YY....Y.............|.YYY..YYY...........|..YEYgggYEgg........|G...ggggggggGG......|GG.gggggggggggG.....|.GgggGGGGgggggggG...|..ggggKYTGgggggggGG.|G.ggggKYTgggggggKgG.|GGgggggYYgggggggggoO|.GggGgggggggggggOyyO|..ggGggwXwXwXOyYYyyO|G.gGggXXXXXXyYYYYyyO|GGggGggwXwXwXOyYYyyO|.GgggGgggggggggOyyyO|..gYYgGGGGGGGGGG.OO.|..gyYgG.............|.GgyYygG............|.ggYYygG............']
};
const PAINTS = { violet: ['Фіалка', 0, '#6554C5'], ink: ['Графіт', 0, '#3C3F63'], berry: ['Малина', 0, '#D63A8C'], sea: ['Бірюза', 0, '#1C96AA'], snow: ['Сніг', 25000, '#D6D8F0'], lime: ['Лайм', 25000, '#7FBF2E'], sun: ['Захід', 45000, '#FF7E5C'], chrome: ['Хром', 60000, '#AEB8DC'], gold: ['Золото', 120000, '#E0A52C'] };
const PATTERNS = { none: ['Без нього', 0], stripe: ['Смуги', 0], wave: ['Хвилі', 20000], camo: ['Камуфляж', 30000], carbon: ['Карбон', 35000], stars: ['Космос', 60000] };
const FANS = { turbo: ['Турбіна', 0], cross: ['Лопаті', 0], star: ['Зірка', 30000], vortex: ['Вихор', 45000] };
const LIGHTS = { cyan: ['Блакить', 0, '#46FAFF'], pink: ['Рожевий', 0, '#FF58BC'], green: ['Зелень', 0, '#5CF08E'], gold: ['Бурштин', 0, '#FFC43D'], white: ['Білий', 15000, '#FFFFFF'], red: ['Вогонь', 15000, '#FF4A4A'], rain: ['Веселка', 80000, null] };
const GLOWS = {
  steady: ['Рівне', 0], breath: ['Дихає', 0], flow: ['Перелив', 0], pulse: ['Серцебиття', 20000], sign: ['Стара вивіска', 25000], run: ['Біжить', 35000],
  comet: ['Комета', 45000], storm: ['Гроза', 50000], sparks: ['Іскри', 55000], equal: ['Еквалайзер', 60000], glitch: ['Збій', 70000], fire: ['Полум’я', 90000]
};
const TEXTS = { cut: ['Гравюра', 0], flat: ['Фарба', 0], neon: ['Неон', 20000], gold: ['Позолота', 40000] };
const SIZES = { s: ['Малий', 0], m: ['Середній', 0], l: ['Великий', 0] };
const LINE_INK = [20, 14, 57];
// ---- The coin: flat pixels like the machines, or its hologram. 64 x 64 pixels, shown at x3. ----
const FORMS = { metal: ['Метал', 0], holo: ['Голограма', 100000] };
// Five flat tones: the lightest, light, main, low, deep.
const METALS = {
  gold: ['Золото', 0, ['#FFF6CF', '#FFD95E', '#F2A922', '#C9770F', '#7A3D0B']], silver: ['Срібло', 0, ['#FFFFFF', '#DCE2FA', '#A9B4DA', '#6B78A8', '#343C6B']], bronze: ['Бронза', 0, ['#FFE6CC', '#F0AE74', '#C97A45', '#8E4A2A', '#4E2214']],
  pink: ['Рожевий', 0, ['#FFE9F4', '#FF9CCB', '#FF4FA8', '#B8237A', '#5C1246']], sea: ['Бірюза', 0, ['#EFFEFF', '#9BF3FF', '#3FD0F0', '#1689B8', '#0D3F6E']], green: ['Смарагд', 15000, ['#E9FFF1', '#8DF2B4', '#3FCB7C', '#1C8A58', '#0C4636']],
  violet: ['Фіалка', 15000, ['#F1EAFF', '#C4B1FF', '#8B6CFF', '#5B3FC4', '#2C1B75']], ruby: ['Рубін', 25000, ['#FFE8EA', '#FF9AA8', '#F0415F', '#A81C44', '#520A2C']], night: ['Обсидіан', 40000, ['#C4B1FF', '#6D5FD0', '#3B2F86', '#231A5C', '#0E0930']], rain: ['Веселка', 90000, null]
};
const SHAPES = { round: ['Коло', 0], octa: ['Вісім кутів', 0], hex: ['Шість кутів', 15000], flower: ['Квітка', 25000], square: ['Квадрат', 25000], gear: ['Шестерня', 35000] };
const RIMS = { studs: ['Заклепки', 0], smooth: ['Гладкий', 0], double: ['Подвійний', 0], ticks: ['Насічка', 15000], dash: ['Штрихи', 15000], beads: ['Намисто', 25000], gems: ['Камінці', 60000] };
const FIELDS = { shine: ['Відблиск', 0], plain: ['Гладке', 0], rays: ['Промені', 0], rings: ['Кола', 15000], checks: ['Ромби', 15000], waves: ['Хвилі', 20000], circuit: ['Мікросхема', 40000], stars: ['Зорі', 30000] };
const FINISHES = { relief: ['У тон', 0], enamel: ['У кольорі', 0], cut: ['Вирізаний', 20000] };
const ICONSIZES = { l: ['Великий', 0], s: ['Малий', 0] };
const EFFECTS = { shine: ['Блиск', 0], none: ['Без нього', 0], sparks: ['Іскри', 25000], halo: ['Сяйво', 40000], orbit: ['Супутники', 70000] };
const BACKS = { one: ['Номінал', 0], sign: ['Підпис', 0], words: ['Свій напис', 0], chip: ['Чип', 20000], gpu: ['Відеокарта', 40000] };
const FN = 64, FC = 31.5, FR = 26, HR = 23;
const formOf = {
  round: (x, y) => Math.hypot(x, y), octa: (x, y) => Math.max(Math.abs(x), Math.abs(y), (Math.abs(x) + Math.abs(y)) * .7071) * 1.03, hex: (x, y) => Math.max(Math.abs(y) * .866 + Math.abs(x) * .5, Math.abs(x)) * 1.05, square: (x, y) => ((Math.abs(x) ** 6 + Math.abs(y) ** 6) ** (1 / 6)) * 1.1,
  flower: (x, y) => Math.hypot(x, y) / (.955 + .045 * Math.cos(Math.atan2(y, x) * 10)), gear: (x, y) => Math.hypot(x, y) / (.945 + .055 * Math.max(-1, Math.min(1, Math.cos(Math.atan2(y, x) * 14) * 3)))
};
const cell = (rows, x, y) => (y < 0 || x < 0 || y >= rows.length || x >= rows[0].length ? '.' : rows[y][x]);
// Big letters are drawn with a square brush: two digits are a point on a 4 x 6 grid.
const STROKES = {
  'А': '0602204246 0444', 'Б': '40000636454433 0333', 'В': '06003041423303 3344453606', 'Г': '400006', 'Ґ': '40410106', 'Д': '06054546 1511203035', 'Е': '40000646 0333', 'Є': '4130100105163645 0333', 'Ж': '2026 0046 4006', 'З': '01103041423313 3344453616 0516', 'И': '00064046', 'І': '2026 1030 1636', 'Ї': '2226 1232 1636 1010 3030', 'Й': '02064246 1030',
  'К': '0006 400346', 'Л': '0615104046', 'М': '0600234046', 'Н': '0006 4046 0343', 'О': '103041453616050110', 'П': '06004046', 'Р': '06003041423303', 'С': '4130100105163645', 'Т': '0040 2026', 'У': '00021343 4045361605', 'Ф': '2026 103041423303020110', 'Х': '0046 4006', 'Ц': '00053530 354546', 'Ч': '00021343 4046', 'Ш': '00064640 2026', 'Щ': '00054540 2025 4546', 'Ь': '00063645443303', 'Ю': '0006 0313 203041453626151120', 'Я': '464010010213 1343 2306',
  D: '00062644422000', F: '400006 0333', G: '41301001051636454323', J: '4045361605', L: '000646', N: '06004640', Q: '103041453616050110 2446', R: '06003041423303 2346', S: '41301001021333444536 1605 1636', U: '000516364540', V: '0002264240', W: '0006234640', Y: '002340 2326', Z: '00400646',
  '?': '01103041422324 2626', '+': '0343 2125', '-': '0343',
  0: '103041453616050110', 1: '112026 1636', 2: '01103041420646', 3: '004023334445361605', 4: '36300444', 5: '40000232434536 1605 1636', 6: '3010010516364543320302', 7: '004016', 8: '103041423313020110 1304051636454433', 9: '163645413010010213 1343'
};
for (const [to, from] of ['AА', 'BВ', 'CС', 'EЕ', 'HН', 'IІ', 'KК', 'MМ', 'OО', 'PР', 'TТ', 'XХ']) STROKES[to] = STROKES[from];
const plainSign = (rows) => rows.split('|').map((row) => [...row].map((v) => (v === 'X' ? 'L' : '.')));
const SIGNS = { '₴': plainSign('.XXXXX..|XX...XX.|.....XX.|XXXXXXXX|...XX...|XXXXXXXX|.XX.....|.XX...XX|..XXXXX.'), '₿': plainSign('..X.X..|XXXXXX.|.XX..XX|.XX..XX|.XXXXX.|.XX..XX|.XX..XX|XXXXXX.|..X.X..') }; // signs of money that the font does not have
const drawn = (sign, w, h, brush) => { // a letter as pixels, or null for a sign that is not in the table
  if (!STROKES[sign]) return null;
  const rows = Array.from({ length: h }, () => new Array(w).fill('.')), sx = (w - brush) / 4, sy = (h - brush) / 6;
  for (const line of STROKES[sign].split(' ')) for (let i = 0; i < Math.max(2, line.length - 2); i += 2) { const p = [0, 1, 2, 3].map((k) => Number(line[i + k] || line[k % 2])), n = 40; for (let k = 0; k <= n; k++) { const x = Math.round((p[0] + (p[2] - p[0]) * k / n) * sx), y = Math.round((p[1] + (p[3] - p[1]) * k / n) * sy); for (let b = 0; b < brush; b++) for (let a = 0; a < brush; a++) rows[y + b][x + a] = 'L'; } }
  return rows;
};
const blocky = (rows, k) => rows.flatMap((row) => Array.from({ length: k }, () => row.flatMap((v) => new Array(k).fill(v))));
// A line of small letters, 5 x 7 pixels each.
const small = (words) => { const rows = Array.from({ length: 7 }, () => []); [...words].forEach((sign, n) => { const one = sign === ' ' ? null : drawn(sign, 5, 7, 1) || trim(lettersOf(sign)).slice(0, 7), w = one ? one[0].length : 2; rows.forEach((row, y) => { if (n) row.push('.'); for (let x = 0; x < w; x++) row.push(one && one[y] && one[y][x] !== '.' ? '#' : '.'); }); }); return rows[0].length ? rows : [['.']]; };
// The player's words on the reverse, laid out inside a circle of radius `r`: [[line, how much below the middle], ...].
const mottoOf = (text, r) => {
  const words = text.trim().toUpperCase().split(/\s+/), wide = (line) => small(line)[0].length, big = trim(lettersOf(words.join(' ')));
  if (words.join('').length < 5 && big[0].length <= r * 2 - 4) return [[big, 0]];
  const lay = (n, torn) => {
    const step = n > 3 ? 8 : 9.5, rest = [...words], lines = [];
    for (let i = 0; i < n; i++) {
      const y = (i - (n - 1) / 2) * step, room = 2 * Math.sqrt(Math.max(0, r * r - (Math.abs(y) + 3) ** 2)); let line = '';
      while (rest.length && wide(line ? line + ' ' + rest[0] : rest[0]) <= room) line = line ? line + ' ' + rest.shift() : rest.shift();
      if (torn && !line && rest.length) { let k = [...rest[0]].length; while (k > 1 && wide([...rest[0]].slice(0, k).join('')) > room) k--; line = [...rest[0]].slice(0, k).join(''); rest[0] = [...rest[0]].slice(k).join(''); if (!rest[0]) rest.shift(); }
      lines.push([line, y]);
    }
    return [lines, rest.length];
  };
  let found = null;
  for (const torn of [false, true]) for (let n = 1; n < 5 && !found; n++) { const [lines, left] = lay(n, torn); if (!left && lines.every(([line]) => line)) found = lines; }
  return (found || lay(4, true)[0]).filter(([line]) => line).map(([line, y]) => [small(line), y]);
};
// The letter of the coin; a crypto sign has two short ticks above and below it.
// A letter with something above it is drawn from its lower part, so that the dots do not run into it.
const MARKED = { 'Ї': ['І', 2], 'Ё': ['Е', 2], 'Й': ['И', 1] };
const signOf = (letter, crypto, size, thin) => {
  const h = size === 's' ? 17 : crypto ? 19 : 24, w = size === 's' ? 15 : crypto ? 19 : 22, brush = thin ? 2 : size === 's' ? 4 : crypto ? 5 : 6;
  const wide = 'ЖФШЩЮMМWQ'.includes(letter), rows = drawn(letter, wide && !crypto ? w + (size === 's' ? 2 : 6) : w, h, wide && !thin && !'MМWQ'.includes(letter) ? brush - 1 : brush) || blocky(SIGNS[letter] || trim(lettersOf(letter, 'L')), size === 's' ? 2 : 3);
  if (MARKED[letter]) {
    const [base, dots] = MARKED[letter], m = thin ? 2 : size === 's' ? 3 : 4, low = drawn(base, w, h - m - 2, thin ? 2 : brush - 1), W = low[0].length, mid = (W - 1) / 2;
    const over = Array.from({ length: W }, (_, x) => (dots === 2 ? Math.abs(Math.abs(x - mid) - m * .95) < m / 2 : Math.abs(x - mid) <= m * .9) ? 'L' : '.'), free = new Array(W).fill('.');
    rows.splice(0, rows.length, ...Array.from({ length: m }, () => over), ...Array.from({ length: thin ? 2 : 1 }, () => free), ...low);
  }
  if (!crypto) return rows;
  const W = rows[0].length, m = W / 2 - .5, q = thin ? 2 : 3, bar = Array.from({ length: W }, (v, x) => (Math.abs(x - m) > 1 && Math.abs(x - m) < 1.2 + q ? 'L' : '.')), gap = thin ? [new Array(W).fill('.')] : [], ticks = Array.from({ length: thin ? 3 : 4 }, () => bar);
  return [...ticks, ...gap, ...rows, ...gap, ...ticks];
};
// Pictures grow x2 or x3 with their corners cut, so that a small drawing stays a drawing.
const grow2 = (rows) => { const out = []; rows.forEach((row, y) => { const a = [], b = []; for (let x = 0; x < row.length; x++) { const e = row[x], n = cell(rows, x, y - 1), w = cell(rows, x - 1, y), r = cell(rows, x + 1, y), s = cell(rows, x, y + 1), free = n !== s && w !== r; a.push(free && w === n ? w : e, free && n === r ? r : e); b.push(free && w === s ? w : e, free && s === r ? r : e); } out.push(a, b); }); return out; };
const grow3 = (rows) => { const out = []; rows.forEach((row, y) => { const q = [[], [], []]; for (let x = 0; x < row.length; x++) { const c = (i, j) => cell(rows, x + i, y + j), A = c(-1, -1), B = c(0, -1), C = c(1, -1), D = c(-1, 0), E = row[x], F = c(1, 0), G = c(-1, 1), H = c(0, 1), I = c(1, 1); if (B !== H && D !== F) { q[0].push(D === B ? D : E, (D === B && E !== C) || (B === F && E !== A) ? B : E, B === F ? F : E); q[1].push((D === B && E !== G) || (D === H && E !== A) ? D : E, E, (B === F && E !== I) || (H === F && E !== C) ? F : E); q[2].push(D === H ? D : E, (D === H && E !== I) || (H === F && E !== G) ? H : E, H === F ? F : E); } else { q[0].push(E, E, E); q[1].push(E, E, E); q[2].push(E, E, E); } } out.push(...q); }); return out; };
const sized = (rows, size) => { const w = Math.max(rows.length, rows[0].length); if (w > 20) return rows; if (w <= 8) return size === 's' ? grow3(rows) : grow2(grow2(rows)); if (w <= 11) return size === 's' ? grow2(rows) : grow3(rows); return size === 's' ? rows : grow2(rows); };
const softened = (light, n) => { // a glow: three blurs of what shines
  const out = new Float32Array(n * n * 3);
  for (const [sigma, k] of [[1.1, .42], [2.6, .5], [5.5, .5]]) {
    const r = Math.ceil(sigma * 2.6), core = []; let sum = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); core.push(v); sum += v; }
    const mid = new Float32Array(n * n * 3);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let i = -r; i <= r; i++) { const X = x + i; if (X < 0 || X >= n) continue; const v = core[i + r] / sum, a = (y * n + x) * 3, b = (y * n + X) * 3; mid[a] += light[b] * v; mid[a + 1] += light[b + 1] * v; mid[a + 2] += light[b + 2] * v; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let i = -r; i <= r; i++) { const Y = y + i; if (Y < 0 || Y >= n) continue; const v = core[i + r] / sum * k, a = (y * n + x) * 3, b = (Y * n + x) * 3; out[a] += mid[b] * v; out[a + 1] += mid[b + 1] * v; out[a + 2] += mid[b + 2] * v; }
  }
  return out;
};
const NIGHT = [11, 7, 34], PLATE = [18, 13, 51];

const FlatCoin = {
  tones(id, own) {
    if (id === 'rain') return (k, x, y) => hsl(Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 1) * 12) * 30, .85, [.94, .8, .62, .44, .26][k]);
    const p = (own[id] || METALS[id][2]).map((c) => (typeof c === 'string' ? hex(c) : c)); return (k) => p[k];
  },
  // What lies on the coin: the picture, the ribbon, the pattern, the marks on the rim.
  parts(side, back, glyphs, R) {
    const c = back ? { ...side, field: 'shine' } : side; // the reverse keeps a calm ground
    const n = FN * FN, icon = new Array(n).fill(null), form = formOf[c.shape] || formOf.round, tape = glyphs.tape, lift = tape ? 5 : 0;
    const put = (rows, cx, cy) => rows.forEach((row, y) => row.forEach((v, x) => { const X = Math.round(cx - row.length / 2 + .5) + x, Y = Math.round(cy - rows.length / 2 + .5) + y; if (v !== '.' && v !== undefined && X >= 0 && Y >= 0 && X < FN && Y < FN) icon[Y * FN + X] = v; }));
    if (!back) put(glyphs.icon, FC, FC - lift);
    else if (c.back === 'one') { put(signOf('1', false, 's', c.form === 'holo'), FC, FC - 6); put(glyphs.tick, FC, FC + 11); }
    else if (c.back === 'sign') { const lines = [glyphs.by, ...glyphs.nick]; lines.forEach((line, n) => put(line, FC, FC + (n - (lines.length - 1) / 2) * 10)); }
    else if (c.back === 'words') glyphs.motto.forEach(([line, y]) => put(line, FC, FC + y));
    else put(c.back === 'gpu' ? grow2(glyphs.gpu) : grow3(glyphs.chip), FC, FC);
    const count = {}; icon.forEach((v) => { if (v) count[v] = (count[v] || 0) + 1; }); const main = Object.keys(count).sort((a, b) => count[b] - count[a])[0], lum = (v) => { const q = hex(PAL[v] || '#FFFFFF'); return q[0] * .3 + q[1] * .59 + q[2] * .11; };
    const rank = {}; Object.keys(count).forEach((v) => { const d = lum(v) - lum(main); rank[v] = v === main ? 1 : v === 'k' || d < -120 ? 4 : d < -14 ? 2 : 0; });
    const on = (x, y) => x >= 0 && y >= 0 && x < FN && y < FN && !!icon[y * FN + x];
    const field = new Uint8Array(n), rim = new Uint8Array(n), F = R - 7;
    const wires = [[-19, -8, -11, -8, -8, -5], [-19, 2, -13, 2, -9, 6, -9, 12], [19, -4, 12, -4, 8, -8, 8, -19], [19, 7, 11, 7, 7, 11, 7, 19], [-6, -19, -6, -12, -2, -8], [0, 19, 0, 12], [-14, 13, -10, 9]];
    const wire = new Uint8Array(n);
    if (c.field === 'circuit') wires.forEach((w) => { for (let i = 0; i + 3 < w.length; i += 2) { const s = Math.max(Math.abs(w[i + 2] - w[i]), Math.abs(w[i + 3] - w[i + 1])); for (let k = 0; k <= s; k++) { const x = Math.round(FC + w[i] + (w[i + 2] - w[i]) * k / s), y = Math.round(FC + w[i + 1] + (w[i + 3] - w[i + 1]) * k / s); if (x >= 0 && y >= 0 && x < FN && y < FN) wire[y * FN + x] = 1; } } const x = Math.round(FC + w[w.length - 2]), y = Math.round(FC + w[w.length - 1]); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) wire[(y + j) * FN + x + i] = 1; });
    const M = { studs: 12, beads: 22, gems: 8 }[c.rim], half = c.rim === 'gems' ? 2.1 : c.rim === 'beads' ? 1.5 : 1, mid = R - 3.5;
    const seats = M ? Array.from({ length: M }, (v, i) => { const a = (i + .5) * 2 * Math.PI / M, d = mid / form(Math.cos(a), Math.sin(a)); return [FC + d * Math.cos(a), FC + d * Math.sin(a)]; }) : [];
    for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) {
      const k = j * FN + i, x = i - FC, y = j - FC, p = form(x, y), a = Math.atan2(y, x) / (2 * Math.PI) + 1, r = Math.hypot(x, y), s = x + y;
      if (p <= F - (c.form === 'holo' ? 1 : 0)) field[k] = c.field === 'shine' ? (s > -20 && s < -12) || (s > -9 && s < -6) : c.field === 'rays' ? Math.floor(a * 18) % 2 : c.field === 'rings' ? Math.floor(r / 2.7) % 2 : c.field === 'checks' ? (Math.floor((i + j) / 5) + Math.floor((i - j + 80) / 5)) % 2 : c.field === 'waves' ? Math.floor((y + 40 + 1.8 * Math.sin(x * .42)) / 2.6) % 2 : c.field === 'circuit' ? wire[k] : c.field === 'stars' ? [[9, 0], [-9, -9], [12, -11], [-13, 5], [2, -15], [-4, 14], [11, 11], [-15, -3], [15, 3]].some(([u, v], q) => { const X = Math.abs(i - Math.round(FC + u)), Y = Math.abs(j - Math.round(FC + v)); return q % 2 ? X + Y < 1 : X + Y < 2; }) : 0;
      if (p > R - 6 && p <= R - 1) {
        if (c.rim === 'ticks') rim[k] = Math.abs(p - mid) < 1.7 && frac(a * 44) < .42 ? 1 : 0;
        if (c.rim === 'dash') rim[k] = Math.abs(p - mid) < .9 && frac(a * 14) < .62 ? 2 : 0;
        if (c.rim === 'double') rim[k] = Math.abs(p - mid) < .75 ? 1 : 0;
        for (const [u, v] of seats) { const X = i - u, Y = j - v, d = c.rim === 'studs' ? Math.max(Math.abs(X), Math.abs(Y)) : Math.hypot(X, Y); if (d <= half) rim[k] = c.rim === 'gems' ? (X < -.3 && Y < -.3 ? 5 : 4) : c.rim === 'beads' ? (X < .2 && Y < .2 ? 2 : 3) : 2; else if (!rim[k] && (c.rim === 'studs' ? X >= -half + .9 && Y >= -half + .9 && X <= half + 1 && Y <= half + 1 : d <= half + 1)) rim[k] = 1; }
      }
    }
    // The ribbon with a word: 1 its edge, 2 its body, 3 a letter, 4 the tails.
    const band = new Uint8Array(n);
    if (tape && !back) { const w = tape[0].length, W = w + 8, x0 = Math.round(FC - W / 2 + .5), y0 = 45, H = 13; const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < FN && y < FN) band[y * FN + x] = v; };
      for (const side of [0, 1]) for (let y = 0; y < 11; y++) for (let x = 0; x < 7; x++) { const X = side ? x0 + W - 3 + x : x0 + 2 - x, notch = x > 6 - Math.max(0, 3 - Math.abs(y - 5)), rim1 = y === 0 || y === 10 || x === 6 || x > 5 - Math.max(0, 3 - Math.abs(y - 5)); if (!notch) set(X, y0 + 3 + y, rim1 ? 1 : 4); }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) set(x0 + x, y0 + y, y === 0 || y === H - 1 || x === 0 || x === W - 1 ? 1 : 2);
      tape.forEach((row, y) => row.forEach((v, x) => { if (v !== '.') set(x0 + 4 + x, y0 + 3 + y, 3); })); }
    return { icon, on, field, rim, band, form, rank };
  },
  metal(c, back, glyphs, own) {
    const R = FR, d = this.parts(c, back, glyphs, R), T = this.tones(c.metal, own), E = this.tones(c.edge, own), gem = lightAt(c.halo, 50, 0), col = new Array(FN * FN).fill(null), body = new Uint8Array(FN * FN), paint = new Uint8Array(FN * FN);
    for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) {
      const k = j * FN + i, x = i - FC, y = j - FC, p = d.form(x, y), up = (-x * .65 - y * .76) / Math.max(1, Math.hypot(x, y)), t = (n) => T(n, x, y), e = (n) => E(n, x, y);
      if (p > R) { if (!d.band[k]) continue; } else {
        body[k] = 1; let v;
        if (p > R - 1) v = LINE_INK;
        else if (p > R - 6) { v = up > .55 ? e(1) : up < -.6 ? e(3) : e(2); if (p > R - 2.2 && up > .8) v = e(0); const m = d.rim[k]; if (m === 1) v = e(4); if (m === 2) v = e(0); if (m === 3) v = e(1); if (m === 4) v = mix(gem, DARK, .18); if (m === 5) v = mix(gem, WHITE, .75); }
        else if (p > R - 7) v = t(4);
        else v = p > R - 8.2 && up < -.35 ? t(2) : d.field[k] ? mix(t(3), t(2), .62) : t(3);
        const mark = d.icon[k];
        if (p <= R - 6) {
          if (mark) {
            paint[k] = 1; const tl = !d.on(i - 1, j - 1), br = !d.on(i + 1, j + 1);
            if (c.finish === 'enamel' && !back) { v = mark === 'L' ? gem : hex(PAL[mark]); if (tl) v = mix(v, WHITE, .45); else if (br) v = mix(v, DARK, .28); }
            else if (c.finish === 'cut' && !back) v = tl ? LINE_INK : mix(t(4), DARK, .55);
            else v = d.rank[mark] === 4 ? t(4) : tl ? t(0) : br ? t(2) : t(d.rank[mark]);
          } else if (c.finish === 'cut' && !back) { if (d.on(i - 1, j - 1)) v = t(1); }
          else if (c.finish === 'enamel' && !back && (d.on(i - 1, j) || d.on(i + 1, j) || d.on(i, j - 1) || d.on(i, j + 1))) v = LINE_INK;
          else if (d.on(i - 1, j - 1) || (!back && (d.on(i - 1, j - 2) || d.on(i, j - 2)))) v = t(4);
        }
        col[k] = v;
      }
      const b = d.band[k]; if (b) { paint[k] = 1; col[k] = b === 1 ? LINE_INK : b === 3 ? E(0, 0, 0) : b === 4 ? E(4, 0, 0) : j === 46 ? E(2, 0, 0) : E(3, 0, 0); if (b === 2 && j > 55) col[k] = mix(E(3, 0, 0), E(4, 0, 0), .5); }
    }
    return { col, body, paint, form: d.form, E };
  },
  holo(c, back, glyphs, own) {
    const R = HR, d = this.parts(c, back, glyphs, R), T = this.tones(c.metal, own), E = this.tones(c.edge, own), gem = lightAt(c.halo, 50, 0), n = FN * FN, col = new Array(n).fill(null), alpha = new Float32Array(n), light = new Float32Array(n * 3);
    const lum = (f, x, y) => { const v = f(2, x, y); return Math.max(...v) < 170 ? f(1, x, y) : v; };
    for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) {
      const k = j * FN + i, x = i - FC, y = j - FC, p = d.form(x, y), a = lum(T, x, y), e = lum(E, x, y), even = j % 2 === 0; let v = null, al = 0, lit = 0;
      if (p <= R) {
        v = mix(a, NIGHT, even ? .66 : .79); al = even ? .88 : .8;
        if (d.field[k]) { v = mix(a, NIGHT, even ? .36 : .62); lit = .07; }
        if (p > R - 7.6 && p <= R - 6.6 && even) { v = e; lit = .45; }
        const m = d.rim[k]; if (p > R - 6 && m) { if (m === 4 || m === 5) { v = m === 5 ? WHITE : gem; lit = .9; } else if (m >= 2 || c.rim === 'ticks' || c.rim === 'double') { v = mix(e, NIGHT, .12); lit = .4; } }
        if (p > R - 1.7) { v = even && p > R - 1.1 && p < R - .4 ? mix(e, WHITE, .5) : e; al = 1; lit = 1; }
        const mark = d.icon[k];
        if (mark && p <= R - 6) {
          const rim = !d.on(i - 1, j) || !d.on(i + 1, j) || !d.on(i, j - 1) || !d.on(i, j + 1);
          if (c.finish === 'enamel' && !back) { const q = mark === 'L' ? gem : hex(PAL[mark]); v = rim ? mix(q, WHITE, .5) : mix(q, NIGHT, even ? .05 : .42); lit = rim ? .9 : .5; al = 1; }
          else if (c.finish === 'cut' && !back) { v = rim ? a : NIGHT; lit = rim ? .8 : 0; al = 1; }
          else if (mark === 'L') { v = even ? mix(a, WHITE, .74) : mix(a, WHITE, .2); lit = 1; al = 1; }
          else { const w = d.rank[mark]; v = rim ? mix(a, WHITE, even ? .74 : .4) : w === 4 ? mix(a, NIGHT, .86) : mix(a, NIGHT, (w === 2 ? .62 : w === 0 ? .2 : .42) + (even ? 0 : .14)); lit = rim ? .9 : w === 4 ? 0 : .16; al = 1; }
        }
      }
      const b = d.band[k]; if (b) { al = 1; v = b === 1 ? e : b === 3 ? WHITE : mix(e, NIGHT, even ? .72 : .84); lit = b === 1 ? .8 : b === 3 ? .7 : 0; }
      if (v) { col[k] = v; alpha[k] = al; for (let q = 0; q < 3; q++) light[k * 3 + q] = v[q] * lit; }
    }
    return { col, alpha, glow: softened(light, FN), form: d.form, tint: lum(E, 9, -9) };
  },
  // turn: 0 the face, half a turn the reverse. stand: with the projector under a hologram.
  draw(c, sides, turn, t, stand = true) {
    turn = Math.round(turn * 12 / Math.PI) * Math.PI / 12; // a coin turns in steps, like a drawn one
    const S = new Sheet(FN, FN), cos = Math.cos(turn), sin = Math.sin(turn), w = Math.max(.04, Math.abs(cos)), side = cos >= 0 ? sides[0] : sides[1], tint = c.form === 'holo' ? side.tint : lightAt(c.halo, 50, t), glint = lightAt(c.halo, 50, t), col = (x) => Math.round((x - FC) / w + FC);
    const R = c.form === 'holo' ? HR : FR, dy = c.form === 'holo' ? (stand ? -6 : 0) : -2;
    if (c.fx === 'halo') for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) { const p = side.form((i - FC) / w, j - FC - dy) - R; if (p > -1 && p < 7) S.put(i, j, lightAt(c.halo, i, t), (1 - Math.max(0, p) / 7) ** 1.7 * (.62 + .2 * Math.sin(t * 2.2))); }
    const orbit = (front) => { if (c.fx === 'orbit') for (let n = 0; n < 3; n++) { const a = t * 1.4 + n * 2.094, z = Math.sin(a); if ((z > 0) !== front) continue; const x = Math.round(FC + Math.cos(a) * 29), y = Math.round(FC + dy + z * 8 - Math.cos(a) * 6); S.box(x - 1, y - 1, 4, 4, LINE_INK); S.box(x, y, 2, 2, glint); S.put(x, y, WHITE); } };
    orbit(false);
    if (c.form === 'holo') {
      const line = Math.floor(t * 22) % 90, slip = frac(t / 5.3) > .965 ? 8 + Math.floor(t / 5.3) * 17 % 40 : -9, beat = .94 + .06 * Math.sin(t * 9);
      if (stand) { for (let y = 40; y < 58; y++) if (y % 2 === 0) { const h = 7 + (57 - y) * .85; for (let x = Math.ceil(FC - h); x <= FC + h; x++) S.put(x, y, mix(tint, NIGHT, .25), .34 * (1 - (57 - y) / 24)); } }
      for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) {
        const J = j - dy; if (J < 0 || J >= FN) continue; const u = col(i + (j >= slip && j < slip + 4 ? 2 : 0)); if (u < 0 || u >= FN) continue; const k = J * FN + u, v = side.col[k], al = side.alpha[k] * beat, g = [0, 1, 2].map((q) => side.glow[k * 3 + q] * (1 - .55 * al)), hi = Math.max(...g) / 255, A = al + (1 - al) * Math.min(1, hi);
        if (A < .012) continue; const lit = v && j === line && c.fx === 'shine' ? .4 : 0, rgb = [0, 1, 2].map((q) => ((v ? v[q] * al : 0) + g[q]) / A); S.put(i, j, lit ? mix(rgb, WHITE, lit) : rgb, A);
      }
      if (stand) { S.box(16, 56, 32, 8, LINE_INK); S.box(17, 57, 30, 6, hex('#3F3191')); S.box(17, 57, 30, 1, hex('#8373E4')); S.box(17, 62, 30, 1, hex('#2A2068')); S.box(23, 54, 18, 3, LINE_INK); S.box(24, 55, 16, 1, mix(tint, WHITE, .7)); S.box(20, 60, 24, 1, tint); }
    } else {
      const on = new Uint8Array(FN * FN), face = new Uint8Array(FN * FN), at = (i, j) => { const u = col(i), J = j - dy; return u >= 0 && u < FN && J >= 0 && J < FN ? J * FN + u : -1; };
      for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) { const k = at(i, j); if (k >= 0 && side.body[k]) face[j * FN + i] = 1; }
      const vx = -5 * sin, steps = 6; // the edge of the coin, seen from a little above
      for (let s = 0; s <= steps; s++) { const X = Math.round(vx * s / steps), Yy = Math.round(5 * s / steps * Math.max(.35, w)); for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) if (face[j * FN + i]) { const a = i + X, b = j + Yy; if (a >= 0 && b >= 0 && a < FN && b < FN) on[b * FN + a] = 1; } }
      for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) { const n = j * FN + i; if (on[n] && !face[n]) { const x = (i - FC) / w, edge = !on[n + 1] || !on[n - 1] || !on[n + FN] || !on[n - FN]; S.put(i, j, edge ? LINE_INK : i % 3 === 0 ? side.E(4, x, j - FC) : x < -17 ? side.E(2, x, j - FC) : side.E(3, x, j - FC)); } }
      const sweep = Math.floor((t * 34) % 170) - 50;
      for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) { const k = at(i, j); if (k < 0 || !side.col[k]) continue; const s = i + j - 62 - sweep, gleam = c.fx === 'shine' && side.col[k] !== LINE_INK && ((s > 0 && s < 7) || (s > 9 && s < 12)); S.put(i, j, gleam ? mix(side.col[k], WHITE, side.paint[k] ? .3 : .42) : side.col[k]); }
    }
    orbit(true);
    if (c.fx === 'sparks') for (let n = 0; n < 5; n++) { const beat = t * .7 + n * .41, k = Math.floor(beat), life = frac(beat), a = (k * 2.4 + n * 1.7) % 6.283, r = 9 + (k * 13 + n * 29) % 19, x = Math.round(FC + Math.cos(a) * r * w), y = Math.round(FC + dy + Math.sin(a) * r), s = Math.round(Math.sin(life * Math.PI) * 3); for (let q = -s; q <= s; q++) { S.put(x + q, y, WHITE); S.put(x, y + q, WHITE); } }
    return S;
  }
};
const ICONS = { crypto: ['Криптознак', 0], letter: ['Літера', 0], ...STICKERS };
const PARTS = [['shape', 'Форма'], ['metal', 'Колір'], ['rim', 'Обідок'], ['field', 'Тло'], ['icon', 'Значок'], ['words', 'Написи'], ['fx', 'Ефект'], ['back', 'Реверс']];
// The pictures of the bank cards lie one under another in design-skins.png (docs/lab/mockups/vault-cards/skins.py): [name, price, row].
const SCENES = {
  planet: ['Планета', 0, 0], city: ['Місто', 0, 1], fire: ['Вулкан', 40000, 2], forest: ['Ліс', 40000, 3], light: ['Маяк', 40000, 4], sakura: ['Сакура', 40000, 5], island: ['Острів', 40000, 6], castle: ['Замок', 40000, 7],
  synth: ['Синтвейв', 50000, 8], aurora: ['Північ', 50000, 9], jelly: ['Медузи', 50000, 10], launch: ['Старт', 60000, 11]
};
// The colours of a picture: five tones from the darkest to the lightest, and how much of its own colours stays.
const SKIES = {
  s0: ['Свої', 0, null], s1: ['Захід', 0, ['#170A2E', '#6B1D52', '#D8425A', '#FF9B52', '#FFF0B0'], .18], s4: ['Рожеві', 20000, ['#1A0A33', '#6A1F7E', '#D63F9E', '#FF93CC', '#FFF0FA'], .16], s3: ['Глибокі', 20000, ['#050A2A', '#0F3480', '#1C86C8', '#5FE6F2', '#F0FFFF'], .16],
  s2: ['Кислі', 20000, ['#08141F', '#10524A', '#43B04A', '#CDF23F', '#FCFFD0'], .14], mint: ['М’ята', 20000, ['#0B1030', '#1C4668', '#2FA59A', '#8DF2C6', '#F4FFF6'], .2], term: ['Термінал', 30000, ['#020A06', '#06301A', '#0E7A3A', '#3CF07A', '#DFFFE8'], 0],
  noir: ['Нуар', 35000, ['#08080F', '#2A2A3A', '#6C6C80', '#BDBDCC', '#FFFFFF'], 'spots'], duo: ['Неонові', 45000, ['#0A0640', '#4A12B8', '#F02BB0', '#38D8FF', '#F2FDFF'], .1], lux: ['Золоті', 60000, ['#120A08', '#4E2C10', '#B07420', '#F6C445', '#FFF7D2'], 0]
};
const EDGES = { thin: ['Тонка', 0], none: ['Без рамки', 0], double: ['Подвійна', 15000], corners: ['Кутики', 20000], neon: ['Неон', 35000], board: ['Плата', 40000], lux: ['Золота', 60000] };
const CARDINKS = { white: ['Білі', 0], tone: ['У тон', 0], ice: ['Лід', 15000], gold: ['Золоті', 25000], neon: ['Неонові', 40000] };
const GLEAMS = { none: ['Без нього', 0], sheen: ['Відблиск', 0], stars: ['Зорепад', 30000], scan: ['Розгортка', 35000], foil: ['Голограма', 70000] };
const LISTS = { paint: PAINTS, pattern: PATTERNS, fan: FANS, c1: LIGHTS, c2: LIGHTS, glow: GLOWS, tstyle: TEXTS, tsize: SIZES, tcolor: LIGHTS, form: FORMS, size: ICONSIZES, shape: SHAPES, metal: METALS, edge: METALS, rim: RIMS, field: FIELDS, finish: FINISHES, fx: EFFECTS, halo: LIGHTS, back: BACKS, scene: SCENES, sky: SKIES, frame: EDGES, ink: CARDINKS, gleam: GLEAMS, sticker: STICKERS, icon: ICONS };
const FAMILY = { c1: 'light', c2: 'light', halo: 'light', tcolor: 'light', edge: 'metal', icon: 'sticker' };
const WORD = { tstyle: 'style', tsize: 'size', tcolor: 'color' };
const LOOK = { paint: 'violet', pattern: 'none', fan: 'turbo', c1: 'cyan', c2: 'pink', glow: 'steady', stickers: [], texts: [] };
// Where the next sticker lands, so that it does not cover the last one.
const SPOTS = { front: [[52, 25], [19, 14], [87, 14], [19, 37], [87, 37], [52, 13]], back: [[52, 25], [38, 16], [76, 16], [38, 35], [76, 35], [64, 25]] };
const spot = (look, side) => { const at = SPOTS[side].find(([x, y]) => !look.stickers.some((item) => item.side === side && Math.abs(item.x - x) < 10 && Math.abs(item.y - y) < 10)) || SPOTS[side][0]; return { x: at[0], y: at[1], side }; };
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const hsl = (h, s, l) => { const f = (n) => { const k = (n + h / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4)]; };
const WHITE = [255, 255, 255], DARK = [20, 14, 57];
const money = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ') + ' ₴';
const frac = (v) => v - Math.floor(v);
const noise = (x, y) => Math.sin(x * .31 + Math.sin(y * .23) * 2) + Math.sin(y * .41 + x * .13) + Math.sin((x - y) * .19);

// Letters as pixels: 8 rows of "#".
const lettersOf = (words, ink = '#') => { const c = document.createElement('canvas'); c.width = 260; c.height = 10; const g = c.getContext('2d', { willReadFrequently: true }); g.font = '8px "Press Start 2P", monospace'; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.fillText(words, 0, 1); const w = Math.max(1, Math.min(258, Math.ceil(g.measureText(words).width))), d = g.getImageData(0, 0, 260, 10).data, rows = []; for (let y = 1; y < 9; y++) { const row = []; for (let x = 0; x < w; x++) row.push(d[(y * 260 + x) * 4 + 3] > 120 ? ink : '.'); rows.push(row); } return rows; };
const trim = (rows) => { let a = 0, b = rows.length - 1, l = 0, r = rows[0].length - 1; const full = (row) => row.some((v) => v !== '.'); if (!rows.some(full)) return [['.']]; while (!full(rows[a])) a++; while (!full(rows[b])) b--; while (rows.every((row) => row[l] === '.')) l++; while (rows.every((row) => row[r] === '.')) r--; return rows.slice(a, b + 1).map((row) => row.slice(l, r + 1)); };
const CHIPPIC = '..#.#.#...|.########.|##......##|.#.####.#.|##.####.##|.#.####.#.|##......##|.########.|..#.#.#...'.split('|');
const GPUPIC = '#.................|##################|#................#|#..####....####..#|#.##..##..##..##.#|#.#.##.#..#.##.#.#|#.##..##..##..##.#|#..####....####..#|##################|#...#.#.#.#.#.....'.split('|');

class Sheet {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); }
  put(x, y, c, a = 1) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4, d = this.d, under = d[i + 3] / 255, all = a + under * (1 - a);
    if (all <= 0) return;
    for (let k = 0; k < 3; k++) d[i + k] = (c[k] * a + d[i + k] * under * (1 - a)) / all;
    d[i + 3] = all * 255;
  }
  box(x, y, w, h, c, a) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, c, a); }
  show(canvas) { if (canvas.width !== this.w) { canvas.width = this.w; canvas.height = this.h; } canvas.getContext('2d').putImageData(new ImageData(this.d, this.w, this.h), 0, 0); }
}
const lightAt = (id, x, t) => (LIGHTS[id][2] ? hex(LIGHTS[id][2]) : hsl(((x * 4 - t * 90) % 360 + 360) % 360, 1, .64));
const hash = (a, b = 0) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
const beat = (t) => { const p = t % 1.3; return Math.exp(-(((p - .12) / .08) ** 2)) + .7 * Math.exp(-(((p - .4) / .09) ** 2)); };
const dying = (part, t) => (hash(Math.floor(t * 9), part) < (part === 3 ? .55 : .1) ? .12 : 1); // a tube of an old sign goes out for a moment
// How strongly the light shines on the card itself at `x`.
const power = (glow, x, t) => (glow === 'breath' ? .45 + .55 * (.5 + .5 * Math.sin(t * 2.2)) : glow === 'run' ? .25 + 1.1 * Math.exp(-(((x - (t * 70) % 160 + 30) / 14) ** 2)) : glow === 'storm' ? (Math.sin(t * 23) + Math.sin(t * 37) > 1.1 ? 1.4 : .35)
  : glow === 'pulse' ? .3 + .8 * beat(t) : glow === 'sign' ? .9 * dying(x < 54 ? 0 : 1, t) : glow === 'comet' ? .5 : glow === 'equal' ? .4 + .6 * Math.abs(Math.sin(t * 5.3)) : glow === 'fire' ? .8 + .25 * Math.sin(t * 13 + x * .2) : .85);
// The light around the card at a point outside it (the body is 9..98 x 4..46): [colour, how strong], or null. Every kind has its own shape.
const EDGE = 262;
function aura(look, x, y, t) {
  const { c1, c2, glow } = look, px = Math.max(9, Math.min(98, x)), py = Math.max(4, Math.min(46, y)), d = Math.hypot(x - px, y - py), both = (k = (x - 26) / 50) => mix(lightAt(c1, x, t), lightAt(c2, x, t), Math.max(0, Math.min(1, k)));
  const tall = glow === 'fire' || glow === 'equal' ? 11 : 8; if (d <= 0 || d >= tall) return null;
  const soft = d < 8 ? (1 - d / 8) ** 1.7 : 0, way = y <= 4 ? px - 9 : x >= 98 ? 89 + py - 4 : y >= 46 ? 131 + 98 - px : 220 + 46 - py; // round the card, from its upper left corner
  if (glow === 'flow') { const k = .5 + .5 * Math.cos(2 * Math.PI * (2 * way / EDGE - t * .45)); return [both(k), soft]; }
  if (glow === 'pulse') { const p = t % 1.3, ring = Math.exp(-(((d - p * 11) / 1.2) ** 2)) * Math.max(0, 1 - p / .8); return [mix(both(), WHITE, ring * .5), Math.min(1, soft * (.25 + .75 * beat(t)) + ring * .8)]; }
  if (glow === 'sign') { const on = dying(Math.floor(way / EDGE * 6), t), tube = Math.exp(-(((d - 3.2) / .75) ** 2)); return [mix(both(), WHITE, tube * .75 * on), Math.min(1, on * (tube + Math.exp(-(((d - 3.2) / 2.4) ** 2)) * .45) + (1 - on) * tube * .3)]; }
  if (glow === 'comet') {
    const tail = (shift) => { const back = frac(t * .4 + shift - way / EDGE); return Math.exp(-back * 9) + (back > .985 ? 1 : 0); }, a = tail(0), b = tail(.5), k = a + b;
    return [mix(mix(lightAt(c1, x, t), lightAt(c2, x, t), b / k), WHITE, Math.max(0, Math.max(a, b) - .72) * 2.4), Math.min(1, soft * .3 + (d < 6 ? (1 - d / 6) ** .8 : 0) * k)];
  }
  if (glow === 'equal') {
    const flat = y < 4 || y > 46, g = Math.floor((flat ? x : y) / 4), high = 1.5 + 8.5 * Math.abs(Math.sin(t * 3.1 + g * 1.7) * Math.sin(t * 4.3 + g * .9 + (y > 46 ? 2 : 0)));
    if (!flat || x < 9 || x > 98) return [both(), soft * .5];
    return (Math.floor(x) % 4 + 4) % 4 === 3 || d > high ? (soft ? [both(), soft * .3] : null) : [d > high - 1 ? WHITE : mix(both(), DARK, d % 2 < 1 ? .28 : 0), 1];
  }
  if (glow === 'glitch') {
    const a = Math.floor(x / 5), b = Math.floor(y / 2), time = Math.floor(t * 8), q = hash(a * 3.1 + b, time + b * .7);
    return q < .34 * (1 - d / 9) ? [q < .05 ? WHITE : q < .18 ? lightAt(c1, x, t) : lightAt(c2, x, t), .95] : [both(), soft * .45];
  }
  if (glow === 'fire') {
    const top = y < 4, side = x < 9 || x > 98, rise = top ? 4 - y : side ? d : d * 1.6, n = .5 + .5 * Math.sin(x * .55 + Math.sin(t * 5 + x * .21) * 1.9) * Math.sin(x * .23 - t * 4.1), wild = hash(Math.floor((side ? y : x) / 2), Math.floor(t * 11));
    const high = top ? 3 + 7 * n + 2.5 * wild : side ? 2 + 4.5 * Math.max(0, Math.sin(y * .34 + t * 7) * Math.sin(y * .15 - t * 2.7 + 1)) + wild : 2.5 + 1.5 * wild, k = rise / high, tone = both();
    return k > 1 ? (soft ? [tone, soft * .35] : null) : [k < .3 ? mix(tone, WHITE, .75) : k < .62 ? mix(tone, WHITE, .25) : mix(tone, [150, 20, 60], .3), 1];
  }
  const colour = both(), k = power(glow === 'sparks' ? 'steady' : glow, Math.max(0, Math.min(108, x)), t) * .9;
  return [colour, Math.min(1, soft * k * (glow === 'sparks' ? .7 : 1))];
}
// Sparks fly off the edges of the card: [x, y, colour, how bright].
const sparksOf = (look, t) => Array.from({ length: 36 }, (_, i) => {
  const life = frac(t * (.55 + hash(i) * .4) + hash(i, 3)), turn = Math.floor(t * (.55 + hash(i) * .4) + hash(i, 3)), x0 = 12 + 84 * hash(i, turn), up = hash(i, 9) < .72;
  return [x0 + (hash(i, turn + 5) - .5) * 18 * life, up ? 3 - 9 * life : 47 + 11 * life * life + 2 * life, mix(x0 < 54 ? lightAt(look.c1, x0, t) : lightAt(look.c2, x0, t), WHITE, .75 * (1 - life)), 1 - life * .55];
});

// Where the card and its fans are in a slot of each server.
// The stickers of a card in a server that cannot simply be made smaller: half of their pixels would be lost.
const MOVING = { flow: 2.2, pulse: 1.3, sign: 3.1, run: 2.3, comet: 2.5, storm: 1.7, sparks: 2.9, equal: 2.3, glitch: 1.1, fire: 1.9 }; // seconds of the big card shown by the four steps of the small one
const TINY = {
  star: '...y...|...y...|yyywyyy|.yywyy.|..yyy..|.yy.yy.|.y...y.', heart: '.rr.rr.|rwrrrrr|rrrrrrr|rrrrrrr|.rrrrr.|..rrr..|...r...', bolt: '...cc|..cc.|.cc..|ccccc|..cc.|.cc..|.c...',
  skull: '.wwwww.|wwwwwww|wkkwkkw|wkkwkkw|wwwkwww|.wwwww.|.wkwkw.', flame: '..o....|..oo.o.|.ooooo.|ooyyooo|ooywyoo|ooyyyoo|.ooooo.', cat: 'v.....v|vv...vv|vvvvvvv|vgvvvgv|vvvrvvv|vvkvkvv|.vvvvv.',
  ghost: '..www..|.wwwww.|wwwwwwS|wkkwkkS|wkkwkkS|wwwwwwS|wwwkwwS|wwwwwwS|wSwSwSS|w.w.S.S', hodl: 'rrrrrrrrrrrrrrrrr|rcKcKcccKccKKcKKr|rcKcKcKcKcKcKcKKr|rcccKcKcKcKcKcKKr|rcKcKcKcKcKcKcKKr|rcKcKcccKccKKcccr|rrrrrrrrrrrrrrrrr',
  katana: '.........w|........wS|.......wS.|......wS..|.....wS...|.y..wS....|.yywS.....|..yy......|.Tyyy.....|TX........'
};

class Painter {
  constructor(data, nick = () => 'CRYP') { this.data = data; this.nick = nick; this.reset(); this.imgs = {}; }
  // After the fonts have come: everything with letters is drawn again.
  reset() { this.masks = {}; this.coins = new Map(); this.done = {}; }
  metalsOf(coin) { const [h, light] = coin.mix || [200, 52], l = light / 100; return { ...this.data().metals, mix: [hsl(h, .9, .94), hsl(h, .85, Math.min(.86, l + .2)), hsl(h, .72, l), hsl(h, .7, l * .66), hsl(h, .72, l * .36)] }; }
  // `came`: the colours and drawings that came on this card from another player (the auction); they belong to the card.
  paintOf({ paint, mix: own = [280, 52], came }) { return paint === 'mix' ? hsl(own[0], .62, own[1] / 100) : hex((came && came.paints[paint]) || this.data().paints[paint] || (PAINTS[paint] || PAINTS.violet)[2]); }
  // The first letter or digit of the short name.
  // The letter of a coin: the player's own one, or the first of the short name.
  signLetter(tick) { return [...(tick || '')].find((v) => STROKES[v]) || [...(tick || 'C')][0]; }
  rowsOf(id, tick, t = 0, came = null) {
    if (id !== 'letter' && id !== 'crypto') { const all = STICKERS[id] && STICKERS[id].slice(2); return all ? all[Math.floor(t / .45) % all.length].split('|') : (came && came.drawings[id]) || this.data().drawings[id] || ['.']; }
    const sign = this.signLetter(tick), rows = drawn(sign, 11, 12, 3) || SIGNS[sign] || trim(lettersOf(sign, 'L'));
    if (id === 'letter') return rows;
    const w = rows[0].length, m = w / 2 - .5, bar = Array.from({ length: w }, (v, x) => (Math.abs(x - m) > .9 && Math.abs(x - m) < 3 ? 'L' : '.'));
    return [bar, bar, ...rows, bar, bar];
  }

  // ---- Drawing ----
  maskOf(words, size) {
    const key = size + words;
    if (!this.masks[key]) { const rows = lettersOf(words), k = { s: 1, m: 2, l: 3 }[size], w = rows[0].length, dots = []; rows.forEach((row, y) => row.forEach((v, x) => { if (v === '#') for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) dots.push([Math.round((x - w / 2) * k) + i, (y - 4) * k + j]); })); this.masks[key] = { dots, w: w * k, h: 8 * k }; }
    return this.masks[key];
  }
  // The inscription as it lies on the card: its pixels and its box.
  laid(one) { const m = this.maskOf(one.v || ' ', one.size), q = one.turn || 0, spin = ([x, y]) => (q === 1 ? [-y, x] : q === 2 ? [-x, -y] : q === 3 ? [y, -x] : [x, y]); return { dots: m.dots.map(spin), w: q % 2 ? m.h : m.w, h: q % 2 ? m.w : m.h }; }
  sticker(sheet, rows, cx, cy, edge = true) {
    const h = rows.length, w = rows[0].length, x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2), on = (x, y) => rows[y] && rows[y][x] && rows[y][x] !== '.';
    if (edge) for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) sheet.put(x0 + x, y0 + y, [241, 238, 255]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) sheet.put(x0 + x, y0 + y, hex(PAL[rows[y][x]]));
  }
  tile(look, x, y) {
    let c = this.paintOf(look);
    if (look.paint === 'gold' || look.paint === 'chrome') c = mix(c, WHITE, Math.max(0, Math.sin(y * .22 + x * .06)) * .5);
    if (look.paint === 'sun') c = mix(hex('#FFC24D'), hex('#D4327E'), Math.min(1, y / 44));
    const p = look.pattern;
    if (p === 'stripe') { const s = (x + y * .5) % 100; if ((s > 22 && s < 29) || (s > 31 && s < 34)) c = mix(c, WHITE, .78); }
    if (p === 'wave' && frac((y + 3 * Math.sin(x / 6)) / 9) < .34) c = mix(c, WHITE, .3);
    if (p === 'camo') { const n = noise(x, y); c = n > .9 ? mix(c, WHITE, .32) : n < -.8 ? mix(c, DARK, .5) : c; }
    if (p === 'carbon') c = mix(c, DARK, (Math.floor(x / 2) + Math.floor(y / 2)) % 2 ? .5 : .24);
    if (p === 'stars') { c = mix(mix(c, [20, 10, 60], .72), [255, 90, 180], Math.max(0, noise(x + 9, y)) * .16); if ((x * 37 + y * 91) % 83 === 0) c = WHITE; }
    return c;
  }
  card(look, side, t, chosen = -1) {
    const S = new Sheet(117, 66), X = 8, Y = 6, back = side === 'back', fx = (x) => (back ? 100 - x : x) + X;
    for (let y = 0; y < 66; y++) for (let x = 0; x < 117; x++) { const light = aura(look, back ? 100 - (x - X) : x - X, y - Y, t); if (light) S.put(x, y, light[0], light[1]); }
    if (look.glow === 'sparks') sparksOf(look, t).forEach(([x, y, c, a]) => { S.put(fx(x), y + Y, c, a); S.put(fx(x) + 1, y + Y, c, a); if (a > .7) { S.put(fx(x), y + Y + 1, c, a); S.put(fx(x) + 1, y + Y + 1, c, a); } });
    const put = (x, y, c, a) => S.put(fx(x), y + Y, c, a);
    for (let x = 22; x < 78; x++) for (let y = 47; y < 53; y++) put(x, y, (x - 22) % 4 === 0 || y === 52 ? DARK : y === 47 ? [255, 236, 160] : [255, 215, 82]);
    for (let y = 2; y < 49; y++) for (let x = 2; x < 9; x++) { const rim = x === 2 || y === 2 || y === 48; put(x, y, rim ? DARK : [225, 219, 255]); }
    for (const y0 of [11, 25]) for (let y = y0; y < y0 + 8; y++) for (let x = 4; x < 7; x++) put(x, y, DARK);
    for (let y = 4; y < 47; y++) for (let x = 9; x < 99; x++) {
      const c = this.tile(look, back ? 100 - x : x, y);
      let v = c;
      if (y === 4 || y === 46 || x === 98) v = DARK;
      else if (y === 5 || y === 45 || x === 9 || x === 97) v = mix(c, DARK, .62);
      else if (y === 6 || y === 44 || x === 10 || x === 96) v = mix(c, DARK, .38);
      else if (y < 9) v = mix(c, WHITE, back ? .4 : .7);
      else if (y > 39 && y < 43) v = mix(mix(c, WHITE, .35), mix(lightAt(look.c1, x, t), lightAt(look.c2, x, t), (x - 9) / 89), .55 * power(look.glow, x, t));
      put(x, y, back && y > 8 && y < 44 ? mix(v, DARK, .14) : v);
    }
    if (back) {
      for (const [x, y] of [[14, 12], [93, 12], [14, 37], [93, 37]]) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) put(x + i, y + j, i || j ? [160, 150, 205] : DARK);
      for (let n = 0; n < 5; n++) for (let y = 16; y < 34; y++) { put(18 + n * 3, y, DARK, .55); }
    } else for (const [cx, id] of [[31, 'c1'], [73, 'c2']]) for (let y = -17; y <= 17; y++) for (let x = -17; x <= 17; x++) {
      const r = Math.hypot(x, y); if (r > 16.4) continue;
      const glow = lightAt(look[id], cx + x, t), p = Math.min(1, .55 + power(look.glow, cx + x, t) * .5), a = Math.atan2(y, x) / (2 * Math.PI) + 1;
      let c = [32, 23, 80];
      if (r > 14.7) c = DARK; else if (r > 12) c = mix(DARK, glow, p);
      else {
        const spin = t * .55;
        const on = look.fan === 'cross' ? frac((a + spin) * 5) < .4 : look.fan === 'star' ? r < 4.4 + 7.6 * Math.abs(frac((a + spin) * 5) - .5) * 2 * .95 && r > 3 : look.fan === 'vortex' ? frac((a + r * .045 + spin) * 3) < .46 : frac((a + r * .021 + spin) * 7) < .42;
        if (on) c = mix(glow, WHITE, .72);
        if (r < 3.3) c = r < 1.2 ? WHITE : glow;
      }
      put(cx + x, 25 + y, c);
    }
    look.texts.forEach((one, index) => {
      if (one.side !== side) return;
      const { dots, w, h } = this.laid(one), X0 = one.x + X, Y0 = one.y + Y, inside = (x, y) => x > X + (back ? 1 : 9) && x < X + (back ? 91 : 98) && y > Y + 4 && y < Y + 46, light = (x) => lightAt(one.color, x, t);
      for (const [x, y] of dots) {
        const px = X0 + x, py = Y0 + y; if (!inside(px, py)) continue;
        if (one.style === 'neon') for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [2, 0], [-2, 0]]) S.put(px + i, py + j, light(x), .17);
        if (one.style === 'cut' && inside(px + 1, py + 1)) S.put(px + 1, py + 1, WHITE, .5);
        if ((one.style === 'gold' || one.style === 'flat') && inside(px + 1, py + 1)) S.put(px + 1, py + 1, [40, 20, 30], .7);
      }
      for (const [x, y] of dots) { const px = X0 + x, py = Y0 + y; if (inside(px, py)) S.put(px, py, one.style === 'neon' ? mix(light(x), WHITE, .65) : one.style === 'flat' ? light(x) : one.style === 'gold' ? mix([255, 244, 180], [226, 146, 30], (y + h / 2) / h) : [24, 15, 62]); }
      if (index === chosen) { const a = Math.ceil(w / 2) + 2, b = Math.ceil(h / 2) + 2, step = Math.floor(t * 5); for (let x = -a; x <= a; x++) for (const y of [-b, b]) if ((x + step + 400) % 4 < 2) S.put(X0 + x, Y0 + y, WHITE); for (let y = -b; y <= b; y++) for (const x of [-a, a]) if ((y + step + 400) % 4 < 2) S.put(X0 + x, Y0 + y, WHITE); }
    });
    look.stickers.forEach((item) => { if (item.side === side) this.sticker(S, this.rowsOf(item.id, '', t, look.came), item.x + X, item.y + Y); });
    if (look.glow === 'glitch' && hash(Math.floor(t * 7), 1) < .34) for (let n = 0; n < 3; n++) { // pieces of it slip aside
      const at = 8 + Math.floor(hash(Math.floor(t * 7), n + 2) * 40), by = (Math.floor(hash(n, Math.floor(t * 7)) * 9) - 4) * 4;
      for (let y = at; y < at + 2 + n * 2; y++) { const row = S.d.slice(y * 468, y * 468 + 468); for (let x = 0; x < 468; x++) S.d[y * 468 + x] = row[(x - by + 468) % 468]; }
    }
    return S;
  }
  // The card in a slot of a server, 62 x 45 pixels like the tiles of server-1.png. The same in every server, to the measure of the
  // usual card (docs/lab/mockups/servers/servers.py, card()): 38 x 19 at (12, 11). The light of the shelf stays of the currency.
  // `step`: of the fans, 0 to 3. The first lies under the others and has the still light around the card; 4 is the first once
  // more, with the light that moves.
  moves(look) { return Boolean(MOVING[look.glow]); }
  mini(look, step = 0) {
    const n = step % 4, first = !step;
    const S = new Sheet(62, 45), put = (x, y, c, a) => S.put(12 + x, 11 + y, c, a), W = 36, H = 17, both = (x) => mix(lightAt(look.c1, x * 2.6, 0), lightAt(look.c2, x * 2.6, 0), Math.max(0, Math.min(1, (x - 10) / 18)));
    // The light: the still one lies under all four steps, what moves is added by each of the other three.
    const live = MOVING[look.glow], time = live ? n / 4 * live + .13 : 1, shine = (x) => (look.glow === 'run' ? (Math.floor(x / 9) === n ? 1 : .3) : Math.min(1, power(look.glow, x * 2.6, time) + .1));
    if (first || live) for (let y = -6; y < 23; y++) for (let x = -6; x < 44; x++) {
      if (x > 0 && x < 38 && y >= 0 && y < 17) continue;
      const light = aura(first ? { ...look, glow: 'steady' } : look, x < 2 ? 9 - (2 - x) * 1.8 : x > 37 ? 98 + (x - 37) * 1.8 : 9 + (x - 2) / 35 * 89, y < 0 ? 4 + y * 1.8 : y > 16 ? 46 + (y - 16) * 1.8 : 4 + y / 16 * 42, time);
      if (light) put(x, y, light[0], light[1] * (first ? (live ? .45 : .85) : .95));
    }
    if (!first && look.glow === 'sparks') sparksOf(look, time).forEach(([x, y, c, a]) => put(2 + (x - 9) / 89 * 35, y < 4 ? (y - 4) / 1.8 : 16 + (y - 46) / 1.8, c, a));
    for (let x = 8; x < 30; x++) for (let y = 17; y < 19; y++) put(x, y, x % 2 ? DARK : [255, 215, 82]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = this.weave(look, x, y);
      put(x + 2, y, y === 0 || y === H - 1 || x === W - 1 ? mix(c, DARK, .75) : y === 1 ? mix(c, WHITE, .62) : y === H - 2 ? mix(mix(c, DARK, .4), both(x), shine(x)) : x === 0 || x === W - 2 ? mix(c, DARK, .3) : c);
    }
    for (const [cx, id] of [[10, 'c1'], [29, 'c2']]) for (let y = -6; y < 7; y++) for (let x = -6; x < 7; x++) {
      const r = Math.hypot(x, y), glow = lightAt(look[id], (cx + x) * 2.6, 0), a = Math.atan2(y, x) / (2 * Math.PI) + 1;
      if (r > 6.5) continue;
      const on = look.fan === 'cross' ? frac((a + n / 16) * 4) < .42 : look.fan === 'star' ? r < 1.4 + 3.4 * Math.abs(frac((a + n / 20) * 5) - .5) * 2 : look.fan === 'vortex' ? frac((a + r * .09 + n / 12) * 3) < .46 : frac((a + r * .045 + n / 16) * 4) < .44;
      put(cx + x, 8 + y, r > 5.4 ? DARK : r > 4.4 ? glow : r < 1.2 ? WHITE : on ? mix(glow, WHITE, .7) : [32, 23, 80]);
    }
    this.miniText(look, put);
    look.stickers.filter((item) => item.side === 'front').forEach((item) => {
      const rows = this.tiny(item.id, look.came), h = rows.length, w = rows[0].length, x0 = Math.round(2 + (item.x - 9) / 90 * W - w / 2), y0 = Math.round((item.y - 4) / 43 * H - h / 2), at = (x, y) => rows[y] && rows[y][x] && rows[y][x] !== '.';
      for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) if (at(x, y)) put(x0 + x, y0 + y, hex(PAL[rows[y][x]])); else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) put(x0 + x, y0 + y, DARK);
    });
    for (let y = 0; y < 19; y++) for (let x = 0; x < 2; x++) put(x, y, !x && ((y > 3 && y < 7) || (y > 8 && y < 12)) ? DARK : [225, 219, 255]);
    return S;
  }
  // The paint and the pattern of that card: fewer and larger pieces than on the big one.
  weave(look, x, y) {
    let c = this.paintOf(look);
    if (look.paint === 'gold' || look.paint === 'chrome') c = mix(c, WHITE, y < 6 ? .32 : y < 8 ? .12 : 0);
    if (look.paint === 'sun') c = mix(hex('#FFC24D'), hex('#D4327E'), Math.min(1, y / 15));
    const p = look.pattern, s = x + Math.floor(y / 2), n = p === 'camo' ? noise(Math.floor(x / 2) * 5.2, Math.floor(y / 2) * 5.2) : 0;
    if (p === 'stripe' && ((s > 4 && s < 8) || s === 9 || (s > 33 && s < 37))) return mix(c, WHITE, .75);
    if (p === 'wave' && (y + [0, 0, 1, 1, 1, 0, 0, -1, -1, -1][x % 10] + 10) % 5 < 2) return mix(c, WHITE, .32);
    if (p === 'camo') return n > .75 ? mix(c, WHITE, .34) : n < -.75 ? mix(c, DARK, .5) : c;
    if (p === 'carbon') return mix(c, DARK, (x + y) % 2 ? .52 : .24);
    if (p === 'stars') return (x * 7 + y * 11) % 23 === 0 ? WHITE : mix(c, [20, 10, 60], .7);
    return c;
  }
  // A sticker for that card: its own small drawing, or the big one made smaller. The bought ones may be a little larger.
  tiny(id, came) {
    if (TINY[id]) return TINY[id].split('|');
    const rows = this.rowsOf(id, '', 0, came), most = STICKERS[id] && STICKERS[id][1] ? 10 : 7, h0 = rows.length, w0 = rows[0].length, k = Math.min(1, most / Math.max(h0, w0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (__, x) => {
      const inks = {}; let full = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const ink = rows[Math.floor((y + (j + .5) / 4) / h * h0)][Math.floor((x + (i + .5) / 4) / w * w0)]; if (ink !== '.') { full += 1; inks[ink] = (inks[ink] || 0) + 1; } }
      return full >= 7 ? Object.keys(inks).sort((a, b) => inks[b] - inks[a])[0] : '.';
    }).join(''));
  }
  // The inscriptions on the face, in small letters; a large word that fits keeps its own ones. A long line of the smallest size
  // could not be read here and would only hide the card.
  miniText(look, put) {
    look.texts.filter((one) => one.side === 'front' && one.v.trim() && (one.size !== 's' || one.v.trim().length < 5)).forEach((one) => {
      const sign = [...one.v.trim()], own = one.size === 'l' ? trim(lettersOf(one.v)) : null, most = one.turn % 2 ? 13 : 33;
      let rows = own && own[0].length <= most ? own : small(sign.join(''));
      while (rows[0].length > most && sign.length > 1) { sign.pop(); rows = small(sign.join('')); }
      for (let n = one.turn || 0; n; n--) rows = rows[0].map((_, x) => rows.map((row) => row[x]).reverse());
      const h = rows.length, w = rows[0].length, inside = (v, low, high) => Math.max(low, Math.min(high, Math.round(v))), at = (x, y) => rows[y] && rows[y][x] && rows[y][x] !== '.';
      const x0 = inside(2 + (one.x - 9) / 90 * 36 - w / 2, 3, 37 - w), y0 = inside((one.y - 4) / 43 * 17 - h / 2, 2, 15 - h), cut = one.style === 'cut';
      const ink = (x) => (cut ? [24, 15, 62] : one.style === 'gold' ? [255, 214, 110] : one.style === 'neon' ? mix(lightAt(one.color, x * 2.6, 0), WHITE, .6) : lightAt(one.color, x * 2.6, 0));
      for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) put(x0 + x, y0 + y, cut ? [226, 219, 255] : DARK);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y)) put(x0 + x, y0 + y, ink(x0 + x));
    });
  }
  // The picture of a bank card, 160 x 98: its colours and its frame. null until design-skins.png has come.
  skin({ scene, sky, frame }) {
    if (!skinArt) return null;
    const W = 160, H = 98, S = new Sheet(W, H), from = SCENES[scene][2] * W * H * 4, [, , tones, stay] = SKIES[sky], ramp = tones && tones.map(hex), bare = frame !== 'thin';
    const toned = (c) => {
      if (!ramp) return c;
      const l = Math.min(.999, Math.pow((c[0] * .3 + c[1] * .55 + c[2] * .15) / 255, .82)) * 4, n = Math.floor(l), v = mix(ramp[n], ramp[n + 1], Math.round((l - n) * 5) / 5), top = Math.max(...c);
      return stay === 'spots' ? (top > 190 && (top - Math.min(...c)) / top > .62 ? c : v) : mix(v, c, stay);
    };
    const at = (x, y) => { const k = from + (y * W + x) * 4; return toned([skinArt[k], skinArt[k + 1], skinArt[k + 2]]); }, line = at(80, 0);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) S.put(x, y, bare ? at(Math.max(2, Math.min(W - 3, x)), Math.max(2, Math.min(H - 3, y))) : at(x, y));
    if (!bare || frame === 'none') return S;
    const ring = (d, c, a) => { for (let x = d; x < W - d; x++) { S.put(x, d, c, a); S.put(x, H - 1 - d, c, a); } for (let y = d + 1; y < H - 1 - d; y++) { S.put(d, y, c, a); S.put(W - 1 - d, y, c, a); } };
    const four = (fn) => { for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) fn((x, y, c, a) => S.put(fx ? W - 1 - x : x, fy ? H - 1 - y : y, c, a)); };
    if (frame === 'double') { ring(0, line); ring(1, DARK, .6); ring(3, line, .8); }
    if (frame === 'corners') { ring(0, DARK); four((put) => { for (let i = 3; i < 20; i++) for (const k of [3, 4]) { const c = k === 3 ? mix(line, WHITE, .55) : line; put(i, k, c); if (i < 15) put(k, i, c); } }); }
    if (frame === 'neon') { for (let d = 0; d < 9; d++) ring(d, line, .8 * (1 - d / 9) ** 1.8); ring(2, mix(line, WHITE, .75)); ring(3, line, .9); }
    if (frame === 'board') {
      ring(0, line); ring(1, DARK, .5);
      four((put) => { const way = (points) => { points.forEach(([x, y], n) => { const [a, b] = points[n + 1] || [x, y], s = Math.max(Math.abs(a - x), Math.abs(b - y)); for (let i = 0; i <= s; i++) put(Math.round(x + (a - x) * i / (s || 1)), Math.round(y + (b - y) * i / (s || 1)), line, .9); }); const [x, y] = points[points.length - 1]; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) put(x + i, y + j, i || j ? mix(line, WHITE, .5) : DARK); }; way([[3, 24], [3, 10], [10, 3], [44, 3]]); way([[6, 19], [6, 12], [12, 6], [28, 6]]); way([[9, 14], [14, 9], [19, 9]]); });
    }
    if (frame === 'lux') {
      ['#4A2408', '#FFF3B8', '#F6BE3A', '#C98A22', '#4A2408'].forEach((c, d) => ring(d, hex(c)));
      four((put) => { for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) { const d = Math.abs(x - 4) + Math.abs(y - 4); if (d < 7) put(x, y, hex(d > 5 ? '#4A2408' : d > 3 ? (x + y < 8 ? '#FFF3B8' : '#C98A22') : d > 1 ? '#F6BE3A' : '#FF4A6A')); } });
      for (const y of [0, H - 5]) for (let x = 72; x < 88; x++) for (let j = 0; j < 5; j++) if (Math.abs(x - 79.5) < 8 - Math.abs(j - 2)) S.put(x, y + j, hex(j === 0 || j === 4 ? '#4A2408' : j === 1 ? '#FFF3B8' : (x - 72) % 4 < 2 ? '#F6BE3A' : '#C98A22'));
    }
    return S;
  }
  // The colour of the frame, for the letters "in tone" and the neon ones.
  lineOf({ scene, sky }) { const S = this.skin({ scene, sky, frame: 'thin' }); return S ? [...S.d.slice(80 * 4, 80 * 4 + 3)] : [255, 255, 255]; }
  coinSides(c) {
    const own = this.metalsOf(c), key = JSON.stringify([c.form, c.shape, c.metal, c.edge, own[c.metal], own[c.edge], c.rim, c.field, c.icon, c.finish, c.size, c.halo, c.back, c.tape, c.tick, c.sign, c.motto, c.blank]);
    if (!this.coins.has(key)) {
      const rows = (list) => list.map((row) => [...row]), thin = c.form === 'holo', nick = this.nick().toUpperCase().slice(0, 18), word = (v, most) => (v.length > most ? small(v) : trim(lettersOf(v || ' ')));
      const glyphs = { icon: c.blank ? [['.']] : c.icon === 'letter' || c.icon === 'crypto' ? signOf(this.signLetter(c.sign || c.tick), c.icon === 'crypto', c.size, thin) : sized(rows(this.rowsOf(c.icon, c.tick)), c.size), tick: word(c.tick || '', 4), by: small('АВТОР'), nick: nick.length < 5 ? [word(nick, 4)] : nick.match(/.{1,6}/g).map(small), chip: rows(CHIPPIC), gpu: rows(GPUPIC), tape: c.tape ? word(c.tape, 6) : null, motto: mottoOf(c.motto || 'ТВІЙ ТЕКСТ', thin ? 18 : 20) };
      if (this.coins.size > 30) this.coins.delete(this.coins.keys().next().value);
      this.coins.set(key, [FlatCoin[c.form](c, false, glyphs, own), FlatCoin[c.form](c, true, glyphs, own)]);
    }
    return this.coins.get(key);
  }
  coinSheet(c, t, turn, stand) { return FlatCoin.draw(c, this.coinSides(c), turn, t, stand); }
  // A small picture for a tile: the whole coin, or a piece of it twice as large.
  coinThumb(patch, turn = 0, base = null, piece = null) {
    const c = { form: 'metal', shape: 'round', metal: 'gold', edge: 'gold', rim: 'smooth', field: 'shine', icon: 'crypto', finish: 'relief', size: 'l', fx: 'none', halo: 'cyan', back: 'one', tape: '', tick: 'C', mix: [200, 52], ...base, ...patch };
    const big = document.createElement('canvas'), out = document.createElement('canvas'), g = out.getContext('2d');
    this.coinSheet(c, 1.4, turn, c.stand).show(big); out.width = 64; out.height = piece ? 40 : 64; g.fillStyle = '#0D0A2B'; g.fillRect(0, 0, 64, 64); g.imageSmoothingEnabled = false;
    if (piece) g.drawImage(big, piece[0], piece[1], 32, 20, 0, 0, 64, 40); else g.drawImage(big, 0, 0);
    return out.toDataURL();
  }
  // The tiles of one part of the coin, in its material and with its letter. True when something new has been drawn.
  coinTiles(part, now) {
    const made = part + now.form + now.tick + now.sign + now.motto; if (this.done[made]) return false;
    this.done[made] = true;
    const all = (group, fn) => Object.keys(LISTS[group]).forEach((id) => { this.imgs[(FAMILY[group] || group) + ':' + id] = this.coinThumb(fn(id), part === 'back' ? Math.PI : 0, null, piece); });
    const plain = now.form === 'holo' ? { metal: 'sea', edge: 'sea' } : { metal: 'gold', edge: 'gold' }, two = { ...plain, form: now.form, tick: now.tick, stand: false }, up = now.form === 'holo' ? 3 : 0;
    let piece = null;
    if (part === 'shape') all('shape', (shape) => ({ ...two, shape, blank: true }));
    if (part === 'metal') { all('metal', (id) => ({ ...two, metal: id, edge: id })); Object.keys(this.data().metals).forEach((id) => { this.imgs['metal:' + id] = this.coinThumb({ ...two, metal: id, edge: id }); }); }
    if (part === 'fx') all('fx', (fx) => ({ ...two, fx }));
    if (part === 'back') all('back', (back) => ({ ...two, back }));
    if (part === 'icon') all('size', (size) => ({ ...two, size, icon: 'heart' }));
    piece = [16, part === 'rim' ? 2 + up : 20 + up / 2];
    if (part === 'rim') all('rim', (rim) => ({ ...two, rim, blank: true, field: 'plain' }));
    if (part === 'field') all('field', (field) => ({ ...two, field, blank: true }));
    if (part === 'icon') all('finish', (finish) => ({ ...two, finish, icon: 'heart', size: 's', field: 'plain' }));
    return true;
  }
  // The tiles of everything else.
  tiles(tick, looks = []) {
    const url = (S) => { const c = document.createElement('canvas'); S.show(c); return c.toDataURL(); }, out = {};
    const swatch = (fn) => { const S = new Sheet(32, 20); for (let y = 0; y < 20; y++) for (let x = 0; x < 32; x++) S.put(x, y, !x || !y || x === 31 || y === 19 ? DARK : y === 1 ? mix(fn(x, y), WHITE, .5) : fn(x, y)); return url(S); };
    Object.keys(PAINTS).forEach((id) => { out['paint:' + id] = swatch((x, y) => this.tile({ paint: id, pattern: 'none' }, x, y * 2)); });
    Object.entries(this.data().paints).forEach(([id, c]) => { out['paint:' + id] = swatch(() => hex(c)); });
    Object.keys(PATTERNS).forEach((id) => { out['pattern:' + id] = swatch((x, y) => this.tile({ paint: 'violet', pattern: id }, x + 16, y + 10)); });
    Object.keys(LIGHTS).forEach((id) => { const S = new Sheet(32, 20); for (let y = 0; y < 20; y++) for (let x = 0; x < 32; x++) { const r = Math.hypot(x - 15.5, y - 9.5), c = lightAt(id, x * 2.6, 0); S.put(x, y, r > 5.4 && r < 7.6 ? mix(c, WHITE, .35) : mix([13, 10, 43], c, Math.exp(-(((r - 6.5) / 3.2) ** 2)) * .7)); } out['light:' + id] = url(S); });
    const crop = (look, side, x0, y0, t) => { const big = this.card({ ...LOOK, ...look }, side, t), S = new Sheet(32, 20); for (let y = 0; y < 20; y++) for (let x = 0; x < 32; x++) { const i = ((y + y0) * 117 + x + x0) * 4; S.put(x, y, [13, 10, 43]); if (big.d[i + 3]) S.put(x, y, big.d.slice(i, i + 3), big.d[i + 3] / 255); } return url(S); };
    Object.keys(FANS).forEach((id) => { out['fan:' + id] = crop({ fan: id }, 'front', 23, 21, 0); });
    const TIMES = { breath: 1.1, run: 1.2, storm: .07, pulse: 1.42, comet: 1.9, sign: .4, equal: .9, fire: 1.1, glitch: .3, sparks: 2, flow: .2 };
    Object.keys(GLOWS).forEach((id) => { const big = this.card({ ...LOOK, glow: id }, 'front', TIMES[id] || 0), S = new Sheet(105, 62); for (let y = 0; y < 62; y++) for (let x = 0; x < 105; x++) { const k = (y * 117 + x + 10) * 4; S.put(x, y, [13, 10, 43]); if (big.d[k + 3]) S.put(x, y, big.d.slice(k, k + 3), big.d[k + 3] / 255); } out['glow:' + id] = url(S); });
    Object.keys(TEXTS).forEach((id) => { out['tstyle:' + id] = crop({ paint: id === 'cut' ? 'violet' : 'ink', texts: [{ v: 'Аб', style: id, size: 's', color: id === 'flat' ? 'pink' : 'cyan', x: 50, y: 26, side: 'back', turn: 0 }] }, 'back', 42, 22, 0); });
    Object.keys(SIZES).forEach((id) => { out['tsize:' + id] = crop({ paint: 'ink', texts: [{ v: 'А', style: 'gold', size: id, color: 'gold', x: 50, y: 26, side: 'back', turn: 0 }] }, 'back', 42, 22, 0); });
    const onDark = (draw) => { const S = new Sheet(32, 20); S.box(0, 0, 32, 20, [13, 10, 43]); draw(S); return url(S); };
    [...Object.keys(ICONS), ...Object.keys(this.data().drawings)].forEach((id) => { const S = new Sheet(32, 32); S.box(0, 0, 32, 32, [13, 10, 43]); this.sticker(S, this.rowsOf(id, tick), 16, 16, false); out['sticker:' + id] = url(S); });
    looks.forEach((look, i) => { const big = this.card(look, 'front', 0), S = new Sheet(58, 36); for (let y = 0; y < 36; y++) for (let x = 0; x < 58; x++) { const k = (Math.min(65, y * 2 - 2) * 117 + x * 2) * 4; if (y && big.d[k + 3]) S.put(x, y, big.d.slice(k, k + 3), big.d[k + 3] / 255); } out['look:' + i] = url(S); });
    Object.assign(this.imgs, out);
  }
}

// The pixels of design-skins.png. Resolves to false when it could not be read: the plain pictures are shown then.
let skinArt = null;
const loadSkins = (src) => (skinArt ? Promise.resolve(true) : new Promise((done) => {
  const picture = new Image();
  picture.onload = () => { try { const node = document.createElement('canvas'); node.width = picture.width; node.height = picture.height; const g = node.getContext('2d', { willReadFrequently: true }); g.drawImage(picture, 0, 0); skinArt = g.getImageData(0, 0, node.width, node.height).data; done(true); } catch (error) { done(false); } };
  picture.onerror = () => done(false);
  picture.src = src;
}));

// A bank card as the vault and the design floor show it. `face`: its painted picture (Painter.skin), or "" while design-skins.png is on its way.
const skinHtml = ({ scene, gleam }, face) => `<i class="skin" style="${face ? `background:url(${face}) 0 0/100% 100%` : `background-position:0 ${SCENES[scene][2] / (Object.keys(SCENES).length - 1) * 100}%`}">${gleam === 'none' ? '' : `<i class="gleam ${gleam}"></i>`}</i>`;
// The colour of its picture, for the letters that follow it.
const lineCss = (painter, one) => `rgb(${mix(painter.lineOf(one), [255, 255, 255], .5).map(Math.round)})`;

root.CrypLabPaint = { loadSkins, skinHtml, lineCss, mix, Painter, Sheet, PAL, INKS, LISTS, FAMILY, WORD, PARTS, FORMS, SCENES, SKIES, METALS, LOOK, spot, hex, hsl, money };
})(typeof self !== "undefined" ? self : this);
