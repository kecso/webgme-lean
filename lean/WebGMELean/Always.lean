/-!
For rules about what happens over time, such as `always abs(c.v) <= 5` (docs/always.md).

A *theory* says how the models of a language behave and proves what follows for every model. Such proofs need numbers and
derivatives. This file states the few laws about them that they use, so that checking a model needs no mathematics library. That
real numbers and their derivatives satisfy these laws is proved once, with Mathlib, in `lean/mathlib/Reals.lean`.
-/
namespace WebGMELean
open Lean.Grind

/-- The exact value of a floating-point number; 0 for what is no number. -/
def exact (x : Float) : Rat :=
  match x.toModel.unpack with
  | .finite sign mantissa exponent _ =>
    let size : Rat := if 0 ≤ exponent then mantissa * 2 ^ exponent.toNat else mantissa / 2 ^ (-exponent).toNat
    match sign with
    | .positive => size
    | .negative => -size
  | _ => 0

example : exact 0.125 = 1 / 8 := by decide +kernel
example : exact (-2.5) = -5 / 2 := by decide +kernel
example : exact 3 = 3 := by decide +kernel

/-- Numbers with the usual arithmetic and order. -/
class Numbers (K : Type) extends Field K, LE K, LT K where
  lawful : Std.LawfulOrderLT K
  linear : Std.IsLinearOrder K
  ordered : OrderedRing K

attribute [instance] Numbers.lawful Numbers.linear Numbers.ordered

/-- Quantities that change over time, from a first moment on. `Der f g` says that `g` is the derivative of `f`. -/
structure Flow (K T : Type) [Numbers K] where
  start : T
  Der : (T → K) → (T → K) → Prop
  /-- A number of the model as a number of `K`. -/
  num : Rat → K
  num_add (a b : Rat) : num (a + b) = num a + num b
  num_mul (a b : Rat) : num (a * b) = num a * num b
  num_lt {a b : Rat} : a < b → num a < num b
  der_const (c : K) : Der (fun _ => c) (fun _ => 0)
  der_add {f f' g g' : T → K} : Der f f' → Der g g' → Der (fun t => f t + g t) (fun t => f' t + g' t)
  der_mul {f f' g g' : T → K} : Der f f' → Der g g' → Der (fun t => f t * g t) (fun t => f' t * g t + f t * g' t)
  /-- A quantity has one derivative. -/
  der_unique {f f' g' : T → K} : Der f f' → Der f g' → f' = g'
  /-- What never rises is never above its first value. -/
  falls {f f' : T → K} : Der f f' → (∀ t, f' t ≤ 0) → ∀ t, f t ≤ f start

/-- The sum of `f` over a list. -/
def sum {α K : Type} [Semiring K] (l : List α) (f : α → K) : K := l.foldr (fun x s => f x + s) 0

section
variable {α K T : Type} [Numbers K]

theorem sum_nonneg {l : List α} {f : α → K} (h : ∀ x ∈ l, 0 ≤ f x) : 0 ≤ sum l f := by
  induction l with
  | nil => simp only [sum, List.foldr]; exact Std.le_refl 0
  | cons a l ih =>
    have := h a List.mem_cons_self
    have := ih fun x hx => h x (List.mem_cons_of_mem _ hx)
    simp only [sum, List.foldr] at *; grind

theorem sum_congr {l : List α} {f g : α → K} (h : ∀ x ∈ l, f x = g x) : sum l f = sum l g := by
  induction l with
  | nil => rfl
  | cons a l ih =>
    have := h a List.mem_cons_self
    have := ih fun x hx => h x (List.mem_cons_of_mem _ hx)
    simp only [sum, List.foldr] at *; grind

theorem le_sum {l : List α} {f : α → K} (h : ∀ x ∈ l, 0 ≤ f x) {a : α} (ha : a ∈ l) : f a ≤ sum l f := by
  induction l with
  | nil => cases ha
  | cons b l ih =>
    have hb := h b List.mem_cons_self
    have hl := sum_nonneg (l := l) (f := f) fun x hx => h x (List.mem_cons_of_mem _ hx)
    have := fun ha => ih (fun x hx => h x (List.mem_cons_of_mem _ hx)) ha
    simp only [sum, List.foldr] at *
    rcases List.mem_cons.mp ha with rfl | ha
    · grind
    · have := this ha; grind

theorem sum_append (f : α → K) (a b : List α) : sum (a ++ b) f = sum a f + sum b f := by
  induction a with
  | nil => simp only [List.nil_append, sum, List.foldr]; grind
  | cons x rest ih => simp only [List.cons_append, sum, List.foldr] at *; rw [ih]; grind

theorem sum_perm (f : α → K) {a b : List α} (h : a.Perm b) : sum a f = sum b f := by
  induction h with
  | nil => rfl
  | cons x _ ih => simp only [sum, List.foldr] at *; rw [ih]
  | swap x y rest => simp only [sum, List.foldr]; grind
  | trans _ _ h1 h2 => exact h1.trans h2

theorem sum_map {β : Type} (g : α → β) (f : β → K) (l : List α) : sum (l.map g) f = sum l fun x => f (g x) := by
  induction l with
  | nil => rfl
  | cons x rest ih => simp only [List.map_cons, sum, List.foldr] at *; rw [ih]

theorem sum_add (f g : α → K) (l : List α) : sum l (fun x => f x + g x) = sum l f + sum l g := by
  induction l with
  | nil => simp only [sum, List.foldr]; grind
  | cons x rest ih => simp only [sum, List.foldr] at *; rw [ih]; grind

/-- For parts with two ends each. -/
theorem sum_ends {β : Type} (a b : α → β) (f : β → K) (l : List α) : sum (l.flatMap fun x => [a x, b x]) f = sum l fun x => f (a x) + f (b x) := by
  induction l with
  | nil => rfl
  | cons x rest ih => rw [List.flatMap_cons, sum_append, ih]; simp only [sum, List.foldr]; grind

theorem sum_filter (p : α → Bool) (f : α → K) (l : List α) : sum l (fun x => if p x then f x else 0) = sum (l.filter p) f := by
  induction l with
  | nil => rfl
  | cons x rest ih =>
    simp only [sum, List.foldr, List.filter_cons] at *; rw [ih]
    cases p x <;> simp only [List.foldr, ite_true, Bool.false_eq_true, ite_false] <;> grind

theorem sum_zero {f : α → K} {l : List α} (h : ∀ x ∈ l, f x = 0) : sum l f = 0 := by
  induction l with
  | nil => rfl
  | cons x rest ih =>
    have := h x List.mem_cons_self; have := ih fun y hy => h y (List.mem_cons_of_mem _ hy)
    simp only [sum, List.foldr] at *; grind

variable (flow : Flow K T)

theorem Flow.num_zero : flow.num 0 = 0 := by
  have := flow.num_add 0 0
  have e : (0 : Rat) + 0 = 0 := by decide +kernel
  rw [e] at this; grind

theorem Flow.num_sub (a b : Rat) : flow.num (a - b) = flow.num a - flow.num b := by
  have := flow.num_add (a - b) b
  have e : a - b + b = a := by grind
  rw [e] at this; grind

theorem Flow.num_half (q : Rat) : flow.num q = 2 * flow.num (q / 2) := by
  have := flow.num_add (q / 2) (q / 2)
  have e : q / 2 + q / 2 = q := by grind
  rw [e] at this; grind

theorem Flow.num_le {a b : Rat} (h : a ≤ b) : flow.num a ≤ flow.num b := by
  rcases Rat.le_iff_lt_or_eq.mp h with h | h
  · have := flow.num_lt h; grind
  · rw [h]; exact Std.le_refl _

theorem Flow.num_nonneg {a : Rat} (h : 0 ≤ a) : 0 ≤ flow.num a := by
  have := flow.num_le h; rwa [flow.num_zero] at this

theorem Flow.num_pos {a : Rat} (h : 0 < a) : 0 < flow.num a := by
  have := flow.num_lt h; rwa [flow.num_zero] at this

theorem Flow.num_sum (l : List α) (f : α → Rat) : flow.num (sum l f) = sum l fun x => flow.num (f x) := by
  induction l with
  | nil => exact flow.num_zero
  | cons a l ih => simp only [sum, List.foldr] at *; rw [flow.num_add, ih]

theorem Flow.der_zero : flow.Der (fun _ => 0) (fun _ => 0) := flow.der_const 0

theorem Flow.der_square {f f' : T → K} (c : K) (h : flow.Der f f') : flow.Der (fun t => c * (f t * f t)) (fun t => 2 * c * (f t * f' t)) := by
  have := flow.der_mul (flow.der_const c) (flow.der_mul h h)
  have e : (fun t => 2 * c * (f t * f' t)) = fun t => 0 * (f t * f t) + c * (f' t * f t + f t * f' t) := by funext t; grind
  rw [e]; exact this

theorem Flow.der_sub {f f' g g' : T → K} (hf : flow.Der f f') (hg : flow.Der g g') : flow.Der (fun t => f t - g t) (fun t => f' t - g' t) := by
  have := flow.der_add hf (flow.der_mul (flow.der_const (-1)) hg)
  have e1 : (fun t => f t - g t) = fun t => f t + -1 * g t := by funext t; grind
  have e2 : (fun t => f' t - g' t) = fun t => f' t + (0 * g t + -1 * g' t) := by funext t; grind
  rw [e1, e2]; exact this

theorem Flow.der_sum {l : List α} {f f' : α → T → K} (h : ∀ x ∈ l, flow.Der (f x) (f' x)) :
    flow.Der (fun t => sum l (f · t)) (fun t => sum l (f' · t)) := by
  induction l with
  | nil => exact flow.der_zero
  | cons a l ih => exact flow.der_add (h a List.mem_cons_self) (ih fun x hx => h x (List.mem_cons_of_mem _ hx))

/-- `abs(x) <= q`. -/
def Flow.Within (x : K) (q : Rat) : Prop := x ≤ flow.num q ∧ -x ≤ flow.num q

theorem square_le {x q : K} (hq : 0 ≤ q) (h : x * x ≤ q * q) : x ≤ q ∧ -x ≤ q := by
  have step : ∀ y : K, y * y ≤ q * q → y ≤ q := by
    intro y hy
    apply Classical.byContradiction; intro no
    have big : q < y := by grind
    have a := OrderedRing.mul_le_mul_of_nonneg_left (Std.le_of_lt big) hq
    have pos : 0 < y := by grind
    have b := OrderedRing.mul_lt_mul_of_pos_right big pos
    grind
  exact ⟨step x h, step (-x) (by grind)⟩
end
end WebGMELean
