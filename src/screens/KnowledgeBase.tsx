import { useMemo, useState } from "react";
import { KB_ARTICLES, KB_CATEGORIES, searchKb, type KbCategoryId } from "../lib/knowledge";
import { BookIcon, ChevronDownIcon, SearchIcon } from "../components/icons";

/** Информационная база: справочник по РЖД, работает без интернета. */
export default function KnowledgeBase() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<KbCategoryId | "all">("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const articles = useMemo(() => {
    const byCategory = category === "all" ? KB_ARTICLES : KB_ARTICLES.filter((a) => a.category === category);
    return searchKb(byCategory, query);
  }, [query, category]);

  const categoryLabel = (id: KbCategoryId) => KB_CATEGORIES.find((c) => c.id === id)?.label ?? "";

  return (
    <div className="stack">
      <div className="search-box">
        <SearchIcon size={18} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Поиск: тормоза, сигналы, КЛУБ…"
          aria-label="Поиск по информационной базе"
          maxLength={80}
        />
      </div>

      <div className="chips kb-cats" role="group" aria-label="Разделы информационной базы">
        <button
          type="button"
          className={`chip ${category === "all" ? "active" : ""}`}
          aria-pressed={category === "all"}
          onClick={() => setCategory("all")}
        >
          Всё
        </button>
        {KB_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`chip ${category === c.id ? "active" : ""}`}
            aria-pressed={category === c.id}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {articles.length === 0 ? (
        <div className="card empty">
          <BookIcon size={30} />
          <p className="muted">Ничего не найдено. Попробуйте другое слово.</p>
        </div>
      ) : (
        <ul className="list-cards">
          {articles.map((a) => {
            const open = openId === a.id;
            return (
              <li key={a.id} className={`card kb-item ${open ? "open" : ""}`}>
                <button
                  type="button"
                  className="kb-head"
                  onClick={() => setOpenId(open ? null : a.id)}
                  aria-expanded={open}
                >
                  <span className="kb-head-text">
                    <span className="kb-cat">{categoryLabel(a.category)}</span>
                    <strong>{a.title}</strong>
                    <span className="muted small">{a.summary}</span>
                  </span>
                  <span className={`history-chevron ${open ? "open" : ""}`}>
                    <ChevronDownIcon size={20} />
                  </span>
                </button>
                {open && (
                  <div className="kb-body">
                    {a.blocks.map((b, i) => (
                      <div key={i} className="kb-block">
                        {b.text && <p>{b.text}</p>}
                        {b.list && (
                          <ul className="kb-list">
                            {b.list.map((li, j) => (
                              <li key={j}>{li}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="hint kb-note">
        Справочник носит информационный характер. Нормы по тормозам и зимней работе даны по ПТЭ и Правилам
        обслуживания тормозов. В работе руководствуйтесь действующими ПТЭ, ИСИ, ИДП, инструкциями, приказами депо
        и местными документами.
      </p>
    </div>
  );
}
