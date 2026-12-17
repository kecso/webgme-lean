/-! Tanks that only leak. The smallest theory that docs/always.md can explain. -/
namespace Leaks
open WebGMELean Lean.Grind

section
variable (checked : Plant) [_Descendants Plant Tank]

/-- A condition on the drawing. -/
def NothingFlowsIn : Prop := ∀ x ∈ (_Descendants.descendants checked : List Tank), 0 ≤ exact x.leak
instance : Decidable (NothingFlowsIn checked) := by unfold NothingFlowsIn; infer_instance

/-- When a limit is high enough. -/
def HeightEnough (_ : Plant) (x : Tank) (limit : Rat) : Prop := 0 ≤ limit ∧ exact x.level * exact x.level ≤ limit * limit
instance (p x limit) : Decidable (HeightEnough p x limit) := by unfold HeightEnough; infer_instance

/-- The equations. This is the part to be trusted. -/
structure Behavior where
  K : Type
  T : Type
  [numbers : Numbers K]
  flow : Flow K T
  h : Tank → T → K
  /-- `der(h) = -leak * h` -/
  leaks : ∀ x ∈ (_Descendants.descendants checked : List Tank), ∃ dh, flow.Der (h x) dh ∧ ∀ t, dh t = - (flow.num (exact x.leak) * h x t)
  start : ∀ x ∈ (_Descendants.descendants checked : List Tank), h x flow.start = flow.num (exact x.level)
end

attribute [instance] Behavior.numbers

variable {checked : Plant} [_Descendants Plant Tank] (b : Behavior checked)
def h (x : Tank) (t : b.T) : b.K := b.h x t

theorem height_stays (only : NothingFlowsIn checked) (x : Tank) (hx : x ∈ (_Descendants.descendants checked : List Tank)) (limit : Rat)
    (enough : HeightEnough checked x limit) (t : b.T) : b.flow.Within (h b x t) limit := by
  obtain ⟨dh, der, law⟩ := b.leaks x hx
  have falls := b.flow.falls (b.flow.der_square 1 der) (fun t => by
    have square := OrderedRing.sq_nonneg (a := b.h x t)
    have := OrderedRing.mul_nonneg (b.flow.num_nonneg (only x hx)) square
    rw [law t]; grind) t
  have top := b.flow.num_le enough.2
  rw [b.flow.num_mul, b.flow.num_mul, ← b.start x hx] at top
  exact square_le (b.flow.num_nonneg enough.1) (by simp only [h]; grind)
end Leaks
