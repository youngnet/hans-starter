import { memo } from "react";
import {
  ArrowRight,
  BookOpen,
  Leaf,
  MapTrifold,
  Plant,
  Sun,
  Users,
} from "@phosphor-icons/react";
import type { Page } from "./useHashRoute";
const pages: { id: Page; name: string; icon: typeof Leaf }[] = [
  { id: "home", name: "小兔花园", icon: Sun },
  { id: "explore", name: "探险地图", icon: MapTrifold },
  { id: "books", name: "绘本屋", icon: BookOpen },
  { id: "garden", name: "宝藏册", icon: Plant },
];

type NavigationProps = {
  resting: boolean;
  booksAllowed: boolean;
  page: Page;
  navigate: (page: Page) => void;
};

export const Header = memo(function Header({
  page,
  resting,
  booksAllowed,
  navigate,
  openParents,
}: NavigationProps & {
  openParents: () => void;
}) {
  const navPage = page === "games" ? "explore" : page;
  return (
    <header
      className={page === "home" ? "site-header home-header" : "site-header"}
    >
      <div className="header-inner">
        <button
          className="brand"
          onClick={() => navigate("home")}
          aria-label="小小汉字园首页"
        >
          <span className="brand-mark">
            <Plant size={29} weight="duotone" />
          </span>
          <span>
            小小汉字园<small>看图 · 听音 · 认字</small>
          </span>
        </button>
        <nav aria-label="主导航">
          {pages
            .filter(
              (p) =>
                !resting ||
                p.id === "home" ||
                (booksAllowed && p.id === "books"),
            )
            .map((p) => (
              <button
                key={p.id}
                onClick={() => navigate(p.id)}
                aria-current={navPage === p.id ? "page" : undefined}
              >
                <p.icon size={22} weight="duotone" /> {p.name}
              </button>
            ))}
        </nav>
        <div className="header-actions">
          <button className="parent-button" onClick={openParents}>
            <Users size={19} /> <span>家长专区</span>
          </button>
        </div>
      </div>
    </header>
  );
});

export const Footer = memo(function Footer({
  page,
  resting,
  booksAllowed,
  navigate,
  openAbout,
}: NavigationProps & { openAbout: () => void }) {
  const navPage = page === "games" ? "explore" : page;
  return (
    <>
      {page !== "home" && (
        <footer className="site-footer">
          <div>
            <Plant size={20} />
            <span>小小汉字园</span>
            <span className="footer-separator">·</span>
            <span>和汉字一起，慢慢长大</span>
          </div>
          <button onClick={openAbout}>
            关于这座小花园 <ArrowRight size={15} />
          </button>
        </footer>
      )}
      <nav className="mobile-nav" aria-label="移动主导航">
        {pages
          .filter(
            (p) =>
              !resting || p.id === "home" || (booksAllowed && p.id === "books"),
          )
          .map((p) => (
            <button
              key={p.id}
              onClick={() => navigate(p.id)}
              aria-current={navPage === p.id ? "page" : undefined}
            >
              <p.icon
                size={23}
                weight={navPage === p.id ? "fill" : "regular"}
              />
              <span>{p.name}</span>
            </button>
          ))}
      </nav>
    </>
  );
});
