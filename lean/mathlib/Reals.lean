import Mathlib.Analysis.Calculus.Deriv.MeanValue
import Mathlib.Analysis.Calculus.Deriv.Mul
import WebGMELean.Always

/-!
The real numbers, with time from 0 on and the usual derivative, satisfy the laws of `WebGMELean.Flow`. So what a theory proves for every
`Flow` holds for real voltages, positions and so on. Needs Mathlib; checked once by `check.sh`, not with every model.
-/
open Set

noncomputable instance : WebGMELean.Numbers ℝ where
  lawful := inferInstance
  linear := inferInstance
  ordered := inferInstance

abbrev Time := {t : ℝ // 0 ≤ t}

/-- A function of time for all real numbers: before 0 it has its value at 0. -/
def onReals (f : Time → ℝ) (s : ℝ) : ℝ := f ⟨max s 0, le_max_right s 0⟩

theorem onReals_at (f : Time → ℝ) (t : Time) : onReals f t.1 = f t := by simp [onReals, max_eq_left t.2]

noncomputable def reals : WebGMELean.Flow ℝ Time where
  start := ⟨0, le_rfl⟩
  Der f g := ∀ t : Time, HasDerivWithinAt (onReals f) (g t) (Ici 0) t.1
  num q := (q : ℝ)
  num_add a b := by exact_mod_cast Rat.cast_add (α := ℝ) a b
  num_mul a b := by exact_mod_cast Rat.cast_mul (α := ℝ) a b
  num_lt h := by exact_mod_cast h
  der_const c t := hasDerivWithinAt_const t.1 (Ici 0) c
  der_add hf hg t := (hf t).fun_add (hg t)
  der_mul hf hg t := by
    have := (hf t).fun_mul (hg t)
    simp only [onReals_at] at this
    exact this
  der_unique hf hg := funext fun t => (uniqueDiffOn_Ici 0 t.1 t.2).eq_deriv _ (hf t) (hg t)
  falls {f f'} hf hneg t := by
    have inside : ∀ s ∈ interior (Ici (0 : ℝ)), HasDerivAt (onReals f) (f' ⟨max s 0, le_max_right s 0⟩) s := by
      intro s hs
      rw [interior_Ici] at hs
      have := hf ⟨s, le_of_lt hs⟩
      have e : (⟨max s 0, le_max_right s 0⟩ : Time) = ⟨s, le_of_lt hs⟩ := Subtype.ext (max_eq_left (le_of_lt hs))
      rw [e]; exact this.hasDerivAt (Ici_mem_nhds hs)
    have down : AntitoneOn (onReals f) (Ici 0) := antitoneOn_of_deriv_nonpos (convex_Ici 0)
      (fun s hs => (hf ⟨s, hs⟩).continuousWithinAt) (fun s hs => (inside s hs).differentiableAt.differentiableWithinAt)
      (fun s hs => by rw [(inside s hs).deriv]; exact hneg _)
    have := down (mem_Ici.mpr le_rfl) t.2 t.2
    rwa [onReals_at, show (0 : ℝ) = (⟨0, le_rfl⟩ : Time).1 from rfl, onReals_at] at this

#print axioms reals
