import { useState } from "react";
import { DRIVER_ROLES, type DriverProfile } from "../lib/settings";
import type { EarningsSettings } from "../lib/earnings";

export function NumField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  const [text, setText] = useState(() => String(value));
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        value={text}
        inputMode="decimal"
        onChange={(e) => {
          const clean = e.target.value.replace(/[^\d.,]/g, "").slice(0, 9);
          setText(clean);
          const n = Number(clean.replace(",", "."));
          onChange(Number.isFinite(n) && n > 0 ? n : 0);
        }}
        aria-label={label}
      />
    </label>
  );
}

/** Поля раздела «Должность». */
export function ProfileFields({
  profile,
  onChange,
}: {
  profile: DriverProfile;
  onChange: (patch: Partial<DriverProfile>) => void;
}) {
  return (
    <>
      <div className="setting">
        <span className="setting-label">Должность</span>
        <div className="segments" role="group" aria-label="Должность">
          {DRIVER_ROLES.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`segment ${profile.role === r.id ? "active" : ""}`}
              aria-pressed={profile.role === r.id}
              onClick={() => onChange({ role: r.id })}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid-2">
        <label className="field">
          <span className="field-label">Фамилия</span>
          <input
            value={profile.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder="Фамилия"
            maxLength={60}
            aria-label="Своя фамилия"
          />
        </label>
        <label className="field">
          <span className="field-label">Табельный №</span>
          <input
            value={profile.tab}
            onChange={(e) => onChange({ tab: e.target.value })}
            inputMode="numeric"
            placeholder="№"
            maxLength={20}
            aria-label="Свой табельный номер"
          />
        </label>
      </div>
      <label className="field">
        <span className="field-label">Депо приписки</span>
        <input
          value={profile.depot}
          onChange={(e) => onChange({ depot: e.target.value })}
          placeholder="Например, ТЧЭ-38 Рыбное"
          maxLength={80}
        />
      </label>
      <label className="field">
        <span className="field-label">Номер удостоверения</span>
        <input
          value={profile.licenseNumber}
          onChange={(e) => onChange({ licenseNumber: e.target.value })}
          placeholder="Например, 1234"
          maxLength={40}
        />
      </label>
    </>
  );
}

/** Поля раздела «Заработок». */
export function EarningsFields({
  earn,
  onChange,
}: {
  earn: EarningsSettings;
  onChange: (patch: Partial<EarningsSettings>) => void;
}) {
  return (
    <>
      <p className="hint">
        Значения по умолчанию взяты из расчётного листка: ставка 291,61 ₽/ч, ночные 40 %, удлинённый участок и
        тяжеловесный/длинносоставный поезд — по 10 %. Все часы смены оплачиваются по ставке; надбавки — сверху.
        Смена до 12 часов — поездная работа, всё свыше 12 часов — следование пассажиром. Ночные часы — с 00:00 до
        06:00.
      </p>
      <NumField
        label="Почасовая ставка, ₽/ч"
        value={earn.hourlyRate}
        onChange={(n) => onChange({ hourlyRate: n })}
      />
      <h4 className="earn-subtitle">Надбавки</h4>
      <NumField
        label="Ночное время (00:00–06:00), %"
        value={earn.nightPercent}
        onChange={(n) => onChange({ nightPercent: n })}
      />
      <NumField
        label="Одиночно следующий локомотив, %"
        value={earn.singleLocoPercent}
        onChange={(n) => onChange({ singleLocoPercent: n })}
      />
      <NumField
        label="Вредность, %"
        value={earn.hazardPercent}
        onChange={(n) => onChange({ hazardPercent: n })}
      />
      <NumField
        label="Удлинённый участок обслуживания, %"
        value={earn.extendedPercent}
        onChange={(n) => onChange({ extendedPercent: n })}
      />
      <NumField
        label="Тяжеловесный и длинносоставный поезд, %"
        value={earn.heavyPercent}
        onChange={(n) => onChange({ heavyPercent: n })}
      />
      <h4 className="earn-subtitle">Пороги и норма</h4>
      <div className="grid-2">
        <NumField
          label="Тяжеловесный поезд: вес от, т"
          value={earn.heavyWeight}
          onChange={(n) => onChange({ heavyWeight: n })}
        />
        <NumField
          label="Длинносоставный поезд: длина от, усл. ваг."
          value={earn.longLength}
          onChange={(n) => onChange({ longLength: n })}
        />
        <NumField
          label="Норма часов в месяц по умолчанию, ч"
          value={earn.monthlyNorm}
          onChange={(n) => onChange({ monthlyNorm: n })}
        />
      </div>
      <p className="hint">
        Одиночный локомотив: в расчётном листке эти часы просто идут по ставке (отдельной надбавки нет). Оставьте 0,
        если у вас так же. Вес и длина вводятся в поездке, «Поездная работа» → «Поезд». Удлинённый участок
        обслуживания отмечается там же галочкой. Если вес и длина не указаны, поездка считается одиночным
        следованием. Норму на конкретный месяц можно поменять в календаре.
      </p>
    </>
  );
}
