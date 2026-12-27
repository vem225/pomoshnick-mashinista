/**
 * Распознавание депо приписки: код или название → станция.
 *
 * Список эксплуатационных локомотивных депо (ТЧЭ) дирекций тяги ОАО «РЖД».
 * Номера депо повторяются на разных железных дорогах, поэтому при неоднозначном
 * номере сначала выбирается депо Московской железной дороги (это основной регион
 * приложения), а название депо или станции в строке имеет приоритет над номером.
 */

type DepotEntry = {
  code: string; // номер депо, например «38»
  name: string; // название депо
  station: string; // станция отправления
  msk?: boolean; // Московская железная дорога — приоритет при совпадении номера
};

const DEPOTS: DepotEntry[] = [
  // Московская железная дорога
  { code: "1", name: "Москва-Пассажирская-Курская", station: "Москва", msk: true },
  { code: "2", name: "Лихоборы-Окружные", station: "Лихоборы", msk: true },
  { code: "5", name: "Орехово", station: "Орехово", msk: true },
  { code: "6", name: "Москва-Сортировочная-Рязанская", station: "Москва", msk: true },
  { code: "18", name: "имени Ильича", station: "Москва", msk: true },
  { code: "23", name: "Бекасово-Сортировочное", station: "Бекасово", msk: true },
  { code: "27", name: "Орёл-Сортировочный", station: "Орёл", msk: true },
  { code: "29", name: "Курск-Сортировочный", station: "Курск", msk: true },
  { code: "33", name: "Ожерелье-Сортировочное", station: "Ожерелье", msk: true },
  { code: "36", name: "Новомосковск", station: "Новомосковск", msk: true },
  { code: "38", name: "Рыбное-Сортировочное", station: "Рыбное", msk: true },
  { code: "39", name: "Рязань", station: "Рязань", msk: true },
  { code: "41", name: "Вязьма-Сортировочная", station: "Вязьма", msk: true },
  { code: "42", name: "Смоленск-Сортировочный", station: "Смоленск", msk: true },
  { code: "46", name: "Брянск-2", station: "Брянск", msk: true },

  // Октябрьская железная дорога
  { code: "1", name: "Московское", station: "Москва" },
  { code: "32", name: "Ржевское", station: "Ржев" },
  { code: "4", name: "Бологовское", station: "Бологое" },
  { code: "14", name: "Санкт-Петербург-Варшавский", station: "Санкт-Петербург-Варшавский" },
  { code: "18", name: "Дно", station: "Дно" },
  { code: "31", name: "Великие Луки", station: "Великие Луки" },
  { code: "8", name: "Санкт-Петербург-Пассажирский-Московский", station: "Санкт-Петербург" },
  { code: "12", name: "Санкт-Петербург-Финляндский", station: "Санкт-Петербург-Финляндский" },
  { code: "25", name: "Медвежья Гора", station: "Медвежья Гора" },
  { code: "26", name: "Кемь", station: "Кемь" },
  { code: "30", name: "Суоярви", station: "Суоярви" },
  { code: "28", name: "Мурманск", station: "Мурманск" },
  { code: "21", name: "Волховстрой", station: "Волховстрой" },
  { code: "22", name: "Бабаево", station: "Бабаево" },
  { code: "5", name: "Кандалакша", station: "Кандалакша" },

  // Калининградская железная дорога
  { code: "", name: "Калининград", station: "Калининград" },

  // Горьковская железная дорога
  { code: "2", name: "Муром", station: "Муром" },
  { code: "6", name: "Горький-Сортировочный", station: "Нижний Новгород" },
  { code: "8", name: "Киров", station: "Киров" },
  { code: "9", name: "Лянгасово", station: "Лянгасово" },
  { code: "14", name: "Юдино", station: "Юдино" },
  { code: "15", name: "Агрыз", station: "Агрыз" },
  { code: "16", name: "Красноуфимск", station: "Красноуфимск" },

  // Северная железная дорога
  { code: "1", name: "Ярославль-Главный", station: "Ярославль" },
  { code: "5", name: "Иваново", station: "Иваново" },
  { code: "6", name: "Буй", station: "Буй" },
  { code: "11", name: "Лоста", station: "Лоста" },
  { code: "13", name: "Няндома", station: "Няндома" },
  { code: "15", name: "Исакогорка", station: "Исакогорка" },
  { code: "19", name: "Котлас", station: "Котлас" },
  { code: "21", name: "Сосногорск", station: "Сосногорск" },
  { code: "22", name: "Печора", station: "Печора" },
  { code: "24", name: "Воркута", station: "Воркута" },

  // Северо-Кавказская железная дорога
  { code: "6", name: "Батайск", station: "Батайск" },
  { code: "1", name: "Лихая", station: "Лихая" },
  { code: "14", name: "Сальск", station: "Сальск" },
  { code: "11", name: "Тимашевская", station: "Тимашевская" },
  { code: "12", name: "Краснодар", station: "Краснодар" },
  { code: "8", name: "Кавказская", station: "Кавказская" },
  { code: "16", name: "Туапсе", station: "Туапсе" },
  { code: "21", name: "Минеральные Воды", station: "Минеральные Воды" },
  { code: "27", name: "Дербент", station: "Дербент" },
  { code: "25", name: "Гудермес", station: "Гудермес" },

  // Юго-Восточная железная дорога
  { code: "2", name: "Ртищево-Восточное", station: "Ртищево" },
  { code: "15", name: "Балашов", station: "Балашов" },
  { code: "4", name: "Лиски-Узловая", station: "Лиски" },
  { code: "3", name: "Россошь", station: "Россошь" },
  { code: "6", name: "Воронеж-Курский", station: "Воронеж" },
  { code: "17", name: "Старый Оскол", station: "Старый Оскол" },
  { code: "14", name: "Елец-Северный", station: "Елец" },
  { code: "12", name: "Кочетовка", station: "Кочетовка" },
  { code: "31", name: "Белгород-Курский", station: "Белгород" },

  // Приволжская железная дорога
  { code: "1", name: "Астрахань-II", station: "Астрахань" },
  { code: "4", name: "М. Горький", station: "Волгоград" },
  { code: "3", name: "Волгоград-Пассажирское", station: "Волгоград" },
  { code: "7", name: "Петров Вал", station: "Петров Вал" },
  { code: "11", name: "Саратов-Пассажирское", station: "Саратов" },
  { code: "12", name: "Сенная", station: "Сенная" },
  { code: "13", name: "Ершов", station: "Ершов" },
  { code: "9", name: "Анисовка", station: "Анисовка" },

  // Куйбышевская железная дорога
  { code: "3", name: "Пенза", station: "Пенза" },
  { code: "5", name: "Рузаевка", station: "Рузаевка" },
  { code: "10", name: "Самара", station: "Самара" },
  { code: "12", name: "Кинель", station: "Кинель" },
  { code: "9", name: "Октябрьск", station: "Октябрьск" },
  { code: "17", name: "Абдулино", station: "Абдулино" },
  { code: "19", name: "Уфа", station: "Уфа" },
  { code: "20", name: "Стерлитамак", station: "Стерлитамак" },
  { code: "14", name: "Ульяновск", station: "Ульяновск" },
  { code: "16", name: "Бугульма", station: "Бугульма" },

  // Свердловская железная дорога
  { code: "17", name: "Пермь-Сортировочная", station: "Пермь" },
  { code: "9", name: "Березники", station: "Березники" },
  { code: "15", name: "Каменск-Уральский", station: "Каменск-Уральский" },
  { code: "6", name: "Свердловск-Пассажирский", station: "Екатеринбург" },
  { code: "5", name: "Свердловск-Сортировочный", station: "Екатеринбург" },
  { code: "13", name: "Егоршино", station: "Егоршино" },
  { code: "8", name: "Ишим", station: "Ишим" },
  { code: "19", name: "Камышлов", station: "Камышлов" },
  { code: "7", name: "Войновка", station: "Войновка" },
  { code: "1", name: "Смычка", station: "Смычка" },
  { code: "12", name: "Серов-Сортировочный", station: "Серов" },
  { code: "18", name: "Сургут", station: "Сургут" },
  { code: "10", name: "Чусовское", station: "Чусовское" },

  // Южно-Уральская железная дорога
  { code: "2", name: "Челябинск", station: "Челябинск" },
  { code: "1", name: "Златоуст", station: "Златоуст" },
  { code: "14", name: "Оренбург", station: "Оренбург" },
  { code: "5", name: "Карталы", station: "Карталы" },
  { code: "3", name: "Курган", station: "Курган" },
  { code: "16", name: "Орск", station: "Орск" },

  // Западно-Сибирская железная дорога
  { code: "2", name: "Омск", station: "Омск" },
  { code: "10", name: "Карасук", station: "Карасук" },
  { code: "3", name: "Барабинск", station: "Барабинск" },
  { code: "4", name: "Новосибирск", station: "Новосибирск" },
  { code: "12", name: "Тайга", station: "Тайга" },
  { code: "14", name: "Белово", station: "Белово" },
  { code: "19", name: "Топки", station: "Топки" },
  { code: "15", name: "Новокузнецк", station: "Новокузнецк" },
  { code: "7", name: "Барнаул", station: "Барнаул" },

  // Красноярская железная дорога
  { code: "7", name: "Абакан-II", station: "Абакан" },
  { code: "2", name: "Красноярск-Главный", station: "Красноярск" },
  { code: "3", name: "Иланская", station: "Иланская" },
  { code: "1", name: "Боготол", station: "Боготол" },
  { code: "5", name: "Ачинск-I", station: "Ачинск" },

  // Восточно-Сибирская железная дорога
  { code: "3", name: "Зима", station: "Зима" },
  { code: "1", name: "Тайшет", station: "Тайшет" },
  { code: "5", name: "Иркутск-Сортировочный", station: "Иркутск" },
  { code: "7", name: "Улан-Удэ", station: "Улан-Удэ" },
  { code: "9", name: "Вихоревка", station: "Вихоревка" },
  { code: "12", name: "Северобайкальск", station: "Северобайкальск" },
  { code: "14", name: "Новая Чара", station: "Новая Чара" },
  { code: "2", name: "Нижнеудинск", station: "Нижнеудинск" },

  // Забайкальская железная дорога
  { code: "3", name: "Чита", station: "Чита" },
  { code: "13", name: "Борзя", station: "Борзя" },
  { code: "6", name: "Могоча", station: "Могоча" },
  { code: "11", name: "Белогорск", station: "Белогорск" },
  { code: "1", name: "Хилок", station: "Хилок" },
  { code: "9", name: "Амурское", station: "Амурское" },
  { code: "5", name: "Чернышевск-Забайкальский", station: "Чернышевск" },

  // Дальневосточная железная дорога
  { code: "1", name: "Облучье", station: "Облучье" },
  { code: "2", name: "Хабаровск-П", station: "Хабаровск" },
  { code: "8", name: "Смоляниново", station: "Смоляниново" },
  { code: "14", name: "Партизанск", station: "Партизанск" },
  { code: "4", name: "Ружино", station: "Ружино" },
  { code: "6", name: "Уссурийск", station: "Уссурийск" },
  { code: "9", name: "Комсомольск-на-Амуре", station: "Комсомольск-на-Амуре" },
  { code: "13", name: "Новый Ургал", station: "Новый Ургал" },
  { code: "11", name: "Тында", station: "Тында" },
  { code: "10", name: "Высокогорная", station: "Высокогорная" },
];

function norm(value: string): string {
  return value.toUpperCase().replace(/Ё/g, "Е").replace(/\s+/g, " ").trim();
}

/** Название станции как одно слово в строке (не часть другого слова). */
function hasPhrase(haystack: string, phrase: string): boolean {
  if (!phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^А-ЯA-Z])${escaped}($|[^А-ЯA-Z])`).test(haystack);
}

/**
 * Станция по строке депо приписки.
 * Примеры: «ТЧЭ-38» → «Рыбное», «ТЧЭ-38 Рыбное» → «Рыбное»,
 * «ТЧ-23 Бекасово-Сортировочное» → «Бекасово», «Орехово» → «Орехово».
 * Если распознать не удалось — пустая строка.
 */
export function stationFromDepot(depot: string): string {
  const input = norm(depot);
  if (!input) return "";

  // 1. Название станции или депо прямо в строке. Берём самое длинное совпадение.
  let best: { station: string; length: number } | null = null;
  for (const d of DEPOTS) {
    for (const candidate of [d.station, d.name]) {
      const key = norm(candidate);
      if (key.length < 2 || !hasPhrase(input, key)) continue;
      if (!best || key.length > best.length) best = { station: d.station, length: key.length };
    }
  }
  if (best) return best.station;

  // 2. Номер депо: «ТЧЭ-38», «ТЧ-38», «ТЧ38», «ТЧЭ 38».
  const m = /ТЧ[ЭР]?\s*[-–№]?\s*(\d{1,3})(?!\d)/.exec(input);
  if (m) {
    const code = String(Number(m[1]));
    const found = DEPOTS.filter((d) => d.code === code);
    if (found.length > 0) {
      const pick = found.find((d) => d.msk) ?? found[0];
      return pick.station;
    }
  }

  return "";
}
