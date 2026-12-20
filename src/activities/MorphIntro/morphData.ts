import guides from "../../data/guides.json";
/**
 * L1 的小故事和「轮廓联想」图形。
 *
 * `historical` 只表示有较稳定的字源材料可供儿童认识；它不是甲骨文/金文
 * 复原。`association` 明确告诉家长：这是把今天的字和物件放在一起记忆，
 * 不是在编造古文字。
 */
export type MorphStory = {
  id: string;
  source: "historical" | "association";
  sourceLabel: string;
  story: string;
  silhouette: string;
  accent: string;
};

const historical = "象形轮廓" as const;
const association = "轮廓联想" as const;

export const MORPH_STORIES: Record<string, MorphStory> = {
  ri: {
    id: "ri",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-ri"],
    silhouette: "M512 170 A340 340 0 1 1 511.9 170 Z M447 510 H577",
    accent: "#d59d48",
  },
  yue: {
    id: "yue",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-yue"],
    silhouette:
      "M408 141 Q787 282 647 685 Q565 846 330 878 Q606 574 408 141 Z M439 496 L598 502",
    accent: "#8c9eaf",
  },
  shan: {
    id: "shan",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-shan"],
    silhouette:
      "M114 612 L274 321 L372 453 L513 177 L656 454 L750 324 L916 612 Z",
    accent: "#78966c",
  },
  shui: {
    id: "shui",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-shui"],
    silhouette:
      "M512 115 C474 211 484 300 512 389 C540 478 550 566 512 661 M477 347 C410 309 348 324 297 383 M547 391 C615 354 676 369 727 428 M440 501 C383 470 335 485 292 531 M584 531 C644 504 690 517 738 567",
    accent: "#6a9a9c",
  },
  mu: {
    id: "mu",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-mu"],
    silhouette:
      "M512 140 V858 M235 392 Q512 282 789 392 M512 328 L351 165 M512 328 L680 165 M512 615 L291 838 M512 615 L736 835",
    accent: "#8a7655",
  },
  shi: {
    id: "shi",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-shi"],
    silhouette:
      "M213 456 L340 200 H793 M366 475 L513 384 L764 479 L699 732 H426 Z",
    accent: "#8b8c85",
  },
  "tian-field": {
    id: "tian-field",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-tian-field"],
    silhouette: "M225 214 H799 V799 H225 Z M512 214 V799 M225 506 H799",
    accent: "#849d68",
  },
  "tu-soil": {
    id: "tu-soil",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-tu-soil"],
    silhouette: "M512 181 V610 M282 499 H742 M177 688 H847",
    accent: "#aa805b",
  },
  niao: {
    id: "niao",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-niao"],
    silhouette:
      "M293 420 Q384 237 582 232 Q755 228 817 368 L702 399 L825 498 Q702 599 529 573 L400 677 L365 541 L229 552 L329 461 Z M637 322 A24 24 0 1 0 638 321",
    accent: "#6d8d79",
  },
  yu: {
    id: "yu",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-yu"],
    silhouette:
      "M161 420 Q310 224 552 296 L734 184 L700 340 L861 420 L700 500 L734 656 L552 544 Q310 616 161 420 Z M391 318 V522 M512 301 V539",
    accent: "#6696a1",
  },
  ma: {
    id: "ma",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-ma"],
    silhouette:
      "M243 268 Q439 133 665 227 L803 325 L717 386 L749 672 L659 672 L618 458 L509 483 L478 681 L388 681 L375 486 L249 475 L198 630 L111 613 L154 403 Z M672 287 L722 224",
    accent: "#a56f55",
  },
  niu: {
    id: "niu",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-niu"],
    silhouette:
      "M512 276 L302 154 L196 217 L284 320 L329 563 L402 723 L475 563 H549 L622 723 L695 563 L740 320 L828 217 L722 154 Z M512 276 V563 M410 382 H614",
    accent: "#917861",
  },
  yang: {
    id: "yang",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-yang"],
    silhouette:
      "M512 239 L374 123 L334 213 L440 327 L396 645 L472 645 L512 493 L552 645 L628 645 L584 327 L690 213 L650 123 Z M401 400 H623 M442 510 H582",
    accent: "#a38c72",
  },
  ren: {
    id: "ren",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-ren"],
    silhouette: "M556 166 Q469 493 249 763 M508 377 L758 736",
    accent: "#bb805e",
  },
  kou: {
    id: "kou",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-kou"],
    silhouette: "M254 250 Q512 180 770 250 L742 714 Q512 770 282 714 Z",
    accent: "#bf8068",
  },
  shou: {
    id: "shou",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-shou"],
    silhouette:
      "M334 673 L319 427 Q320 390 349 390 Q374 391 379 424 L391 518 L404 222 Q405 187 433 189 Q458 191 460 225 L466 510 L480 179 Q482 145 511 148 Q537 151 537 185 L539 514 L558 223 Q563 193 590 195 Q613 200 612 232 L598 565 L655 396 Q670 367 695 379 Q719 393 709 425 L641 641 Q616 711 553 730 Z",
    accent: "#b9846a",
  },
  "mu-eye": {
    id: "mu-eye",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-mu-eye"],
    silhouette:
      "M202 431 Q512 156 822 431 Q512 706 202 431 Z M318 431 Q512 288 706 431 Q512 574 318 431 Z M382 431 A130 130 0 1 0 642 431 A130 130 0 1 0 382 431",
    accent: "#6e9a87",
  },
  er: {
    id: "er",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-er"],
    silhouette:
      "M666 235 Q496 134 347 250 Q237 336 273 496 Q304 633 438 656 Q570 678 633 585 Q671 529 629 487 Q585 443 516 486 Q446 531 420 475 Q398 427 438 380 Q496 315 590 361",
    accent: "#bf856d",
  },
  zu: {
    id: "zu",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-zu"],
    silhouette:
      "M300 216 H696 V426 H300 Z M496 426 Q470 535 399 603 Q334 665 237 716 L344 759 Q483 696 565 603 Q651 505 697 426",
    accent: "#a9785d",
  },
  ya: {
    id: "ya",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-ya"],
    silhouette:
      "M294 237 Q382 154 470 260 L512 345 L554 260 Q642 154 730 237 L692 434 L622 382 L586 698 L512 535 L438 698 L402 382 L332 434 Z",
    accent: "#e1c695",
  },
  xin: {
    id: "xin",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-xin"],
    silhouette:
      "M512 727 C462 671 246 525 246 359 C246 227 394 184 512 307 C630 184 778 227 778 359 C778 525 562 671 512 727 Z M382 379 L424 421 L489 339 M544 339 L609 421 L651 379",
    accent: "#c77869",
  },
  "zi-child": {
    id: "zi-child",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-zi-child"],
    silhouette:
      "M512 155 A112 112 0 1 1 511 155 M512 379 V729 Q512 835 412 819 M512 504 L226 400 M512 504 L797 400",
    accent: "#b67f67",
  },
  nv: {
    id: "nv",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-nv"],
    silhouette:
      "M512 204 Q430 198 381 279 Q334 357 409 434 L579 594 L337 738 M512 434 L687 738 M409 434 Q503 481 617 434",
    accent: "#bb7f69",
  },
  yi: {
    id: "yi",
    source: "association",
    sourceLabel: association,
    story: guides["morph-yi"],
    silhouette: "M210 512 H814",
    accent: "#d09c52",
  },
  "er-two": {
    id: "er-two",
    source: "association",
    sourceLabel: association,
    story: guides["morph-er-two"],
    silhouette: "M244 405 H780 M204 619 H820",
    accent: "#d09c52",
  },
  san: {
    id: "san",
    source: "association",
    sourceLabel: association,
    story: guides["morph-san"],
    silhouette: "M255 325 H769 M215 512 H809 M169 699 H855",
    accent: "#d09c52",
  },
  si: {
    id: "si",
    source: "association",
    sourceLabel: association,
    story: guides["morph-si"],
    silhouette: "M243 238 H781 V786 H243 Z M512 238 V786 M243 512 H781",
    accent: "#d09c52",
  },
  wu: {
    id: "wu",
    source: "association",
    sourceLabel: association,
    story: guides["morph-wu"],
    silhouette:
      "M265 225 A40 40 0 1 1 264.99 225 Z M755 225 A40 40 0 1 1 754.99 225 Z M512 472 A40 40 0 1 1 511.99 472 Z M265 715 A40 40 0 1 1 264.99 715 Z M755 715 A40 40 0 1 1 754.99 715 Z",
    accent: "#d09c52",
  },
  liu: {
    id: "liu",
    source: "association",
    sourceLabel: association,
    story: guides["morph-liu"],
    silhouette:
      "M285 293 A40 40 0 1 1 284.99 293 Z M512 293 A40 40 0 1 1 511.99 293 Z M739 293 A40 40 0 1 1 738.99 293 Z M285 650 A40 40 0 1 1 284.99 650 Z M512 650 A40 40 0 1 1 511.99 650 Z M739 650 A40 40 0 1 1 738.99 650 Z",
    accent: "#d09c52",
  },
  "qi-seven": {
    id: "qi-seven",
    source: "association",
    sourceLabel: association,
    story: guides["morph-qi-seven"],
    silhouette:
      "M245 220 A40 40 0 1 1 244.99 220 Z M424 220 A40 40 0 1 1 423.99 220 Z M603 220 A40 40 0 1 1 602.99 220 Z M782 220 A40 40 0 1 1 781.99 220 Z M662 385 A40 40 0 1 1 661.99 385 Z M542 550 A40 40 0 1 1 541.99 550 Z M422 715 A40 40 0 1 1 421.99 715 Z",
    accent: "#d09c52",
  },
  "ba-number": {
    id: "ba-number",
    source: "association",
    sourceLabel: association,
    story: guides["morph-ba-number"],
    silhouette: "M486 186 L310 708 M538 186 L714 708",
    accent: "#d09c52",
  },
  jiu: {
    id: "jiu",
    source: "association",
    sourceLabel: association,
    story: guides["morph-jiu"],
    silhouette:
      "M220 260 A40 40 0 1 1 219.99 260 Z M393 260 A40 40 0 1 1 392.99 260 Z M566 260 A40 40 0 1 1 565.99 260 Z M456 440 A40 40 0 1 1 455.99 440 Z M346 630 A40 40 0 1 1 345.99 630 Z M566 440 A40 40 0 1 1 565.99 440 Z M566 630 A40 40 0 1 1 565.99 630 Z M680 758 A40 40 0 1 1 679.99 758 Z M817 646 A40 40 0 1 1 816.99 646 Z",
    accent: "#d09c52",
  },
  "shi-ten": {
    id: "shi-ten",
    source: "association",
    sourceLabel: association,
    story: guides["morph-shi-ten"],
    silhouette: "M512 176 V848 M176 512 H848",
    accent: "#d09c52",
  },
  huo: {
    id: "huo",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-huo"],
    silhouette:
      "M512 747 C344 686 282 568 380 456 C419 411 434 343 420 267 C508 310 544 373 537 449 C602 402 620 339 603 271 C728 403 753 555 667 654 C629 699 574 728 512 747 Z M512 665 C455 622 444 556 500 508 C515 546 540 566 557 575 C583 528 588 494 579 463 C646 554 613 634 512 665 Z",
    accent: "#d78254",
  },
  men: {
    id: "men",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-men"],
    silhouette:
      "M287 205 H737 V799 H287 Z M512 205 V799 M368 302 H431 V713 H368 Z M593 302 H656 V713 H593 Z",
    accent: "#977957",
  },
  che: {
    id: "che",
    source: "historical",
    sourceLabel: historical,
    story: guides["morph-che"],
    silhouette:
      "M267 306 H757 V571 H267 Z M338 571 V693 M686 571 V693 M306 693 A92 92 0 1 0 490 693 A92 92 0 1 0 306 693 M534 693 A92 92 0 1 0 718 693 A92 92 0 1 0 534 693",
    accent: "#987955",
  },
  da: {
    id: "da",
    source: "association",
    sourceLabel: association,
    story: guides["morph-da"],
    silhouette:
      "M512 177 V715 M512 283 L259 448 M512 283 L765 448 M512 715 L319 819 M512 715 L705 819 M249 536 H775",
    accent: "#d09c52",
  },
  xiao: {
    id: "xiao",
    source: "association",
    sourceLabel: association,
    story: guides["morph-xiao"],
    silhouette:
      "M512 170 V758 Q512 819 428 793 M278 413 L206 585 M724 414 L814 584",
    accent: "#d09c52",
  },
  shang: {
    id: "shang",
    source: "association",
    sourceLabel: association,
    story: guides["morph-shang"],
    silhouette: "M222 637 H802 M512 637 V293 M447 355 H577",
    accent: "#d09c52",
  },
  xia: {
    id: "xia",
    source: "association",
    sourceLabel: association,
    story: guides["morph-xia"],
    silhouette: "M222 362 H802 M512 362 V705 M447 642 H577",
    accent: "#d09c52",
  },
};

export function getMorphStory(id: string): MorphStory | undefined {
  return MORPH_STORIES[id];
}
