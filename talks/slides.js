'use strict';
const slideInfo = [
  [
    "Formulas for Koornwinder polynomials",
    "Lucas Gagnon, University of Southern California. CMS Winter Meeting, December 13, 2026. Joint work with Laura Colmenarejo and Arun Ram."
  ],
  [
    "Macdonald Polynomials: P not H",
    "The symmetric Macdonald polynomial is characterized by triangularity and orthogonality. The modified basis is shown below."
  ],
  [
    "The BEST formula (for Pλ?)",
    "Macdonald’s tableau formula in box form, followed by the example P indexed by (2)."
  ],
  [
    "Pλ has a nonsymmetric refinement",
    "The sum for P indexed by (2) has three terms. The two formulas below use nonattacking fillings and multiline queues."
  ],
  [
    "What about type B?",
    "The root system poset is aligned with Weyl groups and parameter-labeled affine Dynkin diagrams."
  ],
  [
    "What are Koornwinder polynomials?",
    "The symmetric, nonsymmetric and relative families are Laurent polynomials. The problem is to find a combinatorial formula for Koornwinder polynomials."
  ],
  [
    "The affine Weyl group of type CCₙ",
    "The finite group acts by signed permutations. The affine reflection can move the zero weight. The generators s₂, s₄ and s₀ act on the diagram for (0, −2, 5, 4)."
  ],
  [
    "Demazure–Lusztig operators",
    "The Hecke relations appear next to the corresponding Weyl group relations, above the multiplication rule for T w times T i."
  ],
  [
    "Defining Koornwinder polynomials.",
    "Demazure–Lusztig and Cherednik–Dunkl operators. The leading coefficient and eigenvalue conditions characterize the nonsymmetric polynomials."
  ],
  [
    "Formula 1: Creation by intertwiners",
    "The creation formula starts with 1 at weight zero. The example constructs the polynomial indexed by (1, −1)."
  ],
  [
    "Formula 2: The alcove walk formula",
    "Each intertwiner splits into a crossing and a fold. The choice of sign depends on the length change."
  ],
  [
    "Why “alcove walk”?",
    "The first path crosses all four walls. The second path folds at the second wall. Each path ends with its contribution to the formula."
  ],
  [
    "2^ℓ is not good enough: Compression",
    "When the reflection fixes the suffix weight, its Hecke operator acts by a scalar. The example expands three intertwiners."
  ],
  [
    "Theory meets reality, part 2",
    "The expansion with three intertwiners leads to questions about compression sections and combining coefficients."
  ],
  [
    "Answer to Q1: Koornwinder Box Combinatorics",
    "Trace the spiral order and the two attack patterns. The theorem gives the box-greedy reduced word taking zero to μ."
  ],
  [
    "Corollary of Answer to Q1",
    "A set-valued tableau records the fold positions in each box. The theorem expresses the alcove walk formula as a sum over these tableaux."
  ],
  [
    "Answer to Q2: Compression sections",
    "Around-the-end and across-the-gap sections. If a letter is crossed out in a compression section, every preceding letter in that section must also be crossed out."
  ],
  [
    "Answer to Q2: Compression tableaux",
    "The two tableaux differ in box (4, 2). The left tableau meets the condition and the right one violates it."
  ],
  [
    "Formula 3: compression formula",
    "The theorem sums compression weights over compression tableaux. Each section of length k contributes k plus one choices in place of two to the k."
  ],
  [
    "What does compression give us?",
    "Type A, the two questions about compression, and the open problem. The reported summand counts are 374,908,452,864 for alcove walks, 510,722,048 for CGR compression and 504,737,024 for three-box compression."
  ],
  [
    "Thank you!",
    ""
  ],
  [
    "Compression still leaves an exponential sum",
    "The 15 boxes of the shape (−3, −3, −3, −3, −1, −1, −1) show around-the-end sections in blue and across-the-gap sections in rust. Compression reduces the number of summands from 2.23 × 10⁴³ to 9.13 × 10³¹, a factor of about 244 billion. Each extra copy of column −2 multiplies the compressed count by 2²⁸."
  ]
];

function slideSource(number, width) {
  return 'slides/' + String(number).padStart(2,'0') + '-' + width + '.webp';
}
