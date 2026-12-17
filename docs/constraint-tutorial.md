# Writing rules: a tutorial

Every rule here is about **SignalFlowSystem**, a sample that comes with WebGME, so you can try it: create a project from that seed, open
**FM Receiver**, choose the *ConstraintManager* tab and the scope **Compound**, paste a rule, and press the play button
([the steps in detail](../README.md#try-it)). The comment `// Result:` says what the check finds on FM Receiver. A test runs all of them.

1. [The sample](#the-sample)
2. [A first rule](#a-first-rule)
3. [The scope](#the-scope)
4. [Every, some, exactly one](#every-some-exactly-one)
5. [Reading an element](#reading-an-element)
6. [Combining conditions](#combining-conditions)
7. [Counting and uniqueness](#counting-and-uniqueness)
8. [Following connections](#following-connections)
9. [Common patterns](#common-patterns)
10. [When a rule does not work](#when-a-rule-does-not-work)
11. [Reference](#reference)

## The sample

FM Receiver is a radio: blocks that pass signals to each other. These are the concepts of its language, as the *Meta* tab shows them:

| Concept | What it is | Holds |
| --- | --- | --- |
| `Compound` | a block made of other blocks | attribute `name`, pointer `assign` to the hardware |
| `Primitive` | a block that is not divided further | attribute `function`, pointer `assign` |
| `Processing` | either of the two; `Compound` and `Primitive` are kinds of it | |
| `Input`, `Output` | where signals enter and leave a block; both are kinds of `Port` | |
| `Flow` | a connection between two ports | pointers `src` and `dst` |
| `Parameter` | a setting of a block | attributes `DataType`, `InitValue`, `Size` |

Every element also has a `name`. In your own project, use the names of your own concepts. The editor completes them.

## A first rule

```constraints
constraintset Tutorial for Compound

constraint ParametersTyped [error]
// Every parameter says what type of data it holds.
// Result: Holds
forall p in descendants(Parameter): p.DataType != ""
```

- `constraintset Tutorial for Compound` names the set and its scope. It is the first line, once, above all rules.
- `constraint ParametersTyped [error]` names the rule. The word in brackets is `error`, `warning` or `info`. It is for the reader:
  the check treats all three the same.
- A comment starts with `//`.
- The rule itself reads: for every `Parameter` `p` at any depth, the attribute `DataType` of `p` is not empty.

## The scope

`for Compound` says that the rules are about **one** `Compound` and what is in it. When you run the check you choose which one. A
project can have many, and each is checked by itself.

A concept name stands for elements in that scope:

| Written | Means |
| --- | --- |
| `Primitive` | the primitives **directly** in the chosen block |
| `descendants(Primitive)` | the primitives at any depth |
| `descendants(Primitive, b)` | the primitives below the element `b` |

The difference matters. FM Receiver has primitives of its own, and others inside its sub-blocks:

```constraints
constraint AtMostSix [error]
// Result: Holds
count(Primitive) <= 6

constraint AtMostSixAnywhere [error]
// Result: Broken
count(descendants(Primitive)) <= 6
```

A kind counts as what it is a kind of: `descendants(Port)` has all inputs and outputs.

## Every, some, exactly one

| Form | Is true when |
| --- | --- |
| `forall x in T: rule` | `rule` is true for every `x`, also when there is none |
| `exists x in T: rule` | it is true for at least one |
| `one x in T: rule` | it is true for exactly one |

Each may have a filter before the colon, `where`, and they can be nested:

```constraints
constraint HasSpeakers [error]
// Result: Holds
exists p in Primitive: p.name == "Speakers"

constraint OneMixer [error]
// Result: Holds
one c in Compound: c.name == "Mixer"

constraint InputsFed [error]
// Every input gets a signal.
// Result: Broken at 1 element
forall i in descendants(Input): exists f in descendants(Flow): f->dst == i

constraint SizesPositive [error]
// Result: Holds
forall p in descendants(Parameter) where p.Size != 0: p.Size > 0

constraint BlocksHaveOutputs [error]
// The speakers and the display have none.
// Result: Broken at 2 elements
forall b in Processing: exists o in descendants(Output, b): true
```

When a `forall` is broken, the check names the elements for which it fails. For `exists` there is no single element to name.

## Reading an element

| Written | Means |
| --- | --- |
| `x.name` | an attribute |
| `x->dst` | the element a pointer leads to |
| `x[set]` | the members of a set |
| `x.parent` | the element that `x` is in |
| `x.children` | the elements in `x`, for `count` and `isEmpty` |

Three signs are needed because an attribute, a pointer and a set may have the same name.

```constraints
constraint FunctionsNamed [warning]
// Result: Broken at 8 elements
forall p in descendants(Primitive): p.function != ""

constraint FlowsConnected [error]
// Both ends of every flow are set.
// Result: Holds
forall f in descendants(Flow): f->src != null and f->dst != null

constraint NotIntoItself [error]
// Result: Holds
forall f in descendants(Flow): f->src != f->dst

constraint NothingFromSpeakers [error]
// Result: Holds
forall f in descendants(Flow): f->src.name != "Speakers"

constraint NoEmptyBlocks [error]
// Result: Holds
forall b in Processing: !isEmpty(b.children)
```

**`x->p != null`** asks whether the pointer is set, even if its target is outside the chosen block. Reading on, as in `f->src.name`,
sees only targets inside it. If there is none, `==` is false and `!=` is true, and `<` is refused.

Reading on works when the pointer leads to one concept. If it can lead to several, the check says so. Compare the target with an
element instead: `exists t in descendants(T): x->p == t and t.name == "..."`.

## Combining conditions

`and`, `or`, `not` (or `!`) and `implies`. `a implies b` is false only when `a` is true and `b` is not.

```constraints
constraint IntegersStart [warning]
// A parameter of type Integer has a start value.
// Result: Holds
forall p in descendants(Parameter): p.DataType == "Integer" implies p.InitValue != ""

constraint FedOrDisplay [error]
// Every input gets a signal, or it belongs to the display.
// Result: Broken at 1 element
forall i in descendants(Input):
  (exists f in descendants(Flow): f->dst == i) or (exists b in Compound: b.name == "FFT Display" and i.parent == b)
```

Put a `forall`, `exists` or `one` in parentheses when something follows it. Without them it reaches to the end of the rule.

Compare text with `==` and `!=`, and numbers also with `<`, `<=`, `>`, `>=`.

## Counting and uniqueness

```constraints
constraint FewInputs [error]
// No block has more than eight inputs, counting those of the blocks in it.
// Result: Holds
forall b in descendants(Processing): count(descendants(Input, b)) <= 8

constraint BlockNamesUnique [error]
// Result: Holds
unique(Processing, name)

constraint PortNamesUnique [error]
// Result: Broken at 16 elements
unique(descendants(Port), name)
```

`unique(T, attribute)` works for text, whole numbers and true/false.

## Following connections

`supported(x, Connection, End)` follows connections from `x`, from their `src` to their `dst`, until they reach an `End`. It is true when
**every** way leads to an `End` and none runs in a circle. It was made for safety arguments, where every claim must end in evidence:

```
forall g in descendants(Goal): supported(g, SupportedBy, Solution, SupportRef->Ref)
```

The last part is optional: a `SupportRef` stands for the element that its pointer `Ref` names. In the radio it can follow signals:

```constraints
constraint OutputsArrive [error]
// Every output leads to an input.
// Result: Holds
forall o in descendants(Output): supported(o, Flow, Input)
```

The check names the element where a way breaks off, not every element before it.

## Common patterns

| You want | Write |
| --- | --- |
| Something is filled in | `forall p in descendants(Parameter): p.DataType != ""` |
| A pointer is set | `forall f in descendants(Flow): f->dst != null` |
| Everything is covered by something | `forall i in descendants(Input): exists f in descendants(Flow): f->dst == i` |
| Nothing leads to it | `forall i in descendants(Input): not (exists f in descendants(Flow): f->dst == i)` |
| Exactly one | `one c in Compound: c.name == "Mixer"` |
| No value twice | `unique(Processing, name)` |
| No value twice, but only among some | `forall a in T where ...: forall b in T where ...: a.name == b.name implies a == b` |
| A number in a range | `count(Flow) >= 1 and count(Flow) <= 20` |

Rules about what happens **over time** have a form of their own, see [always.md](always.md).

## When a rule does not work

| The check says | Do this |
| --- | --- |
| *Not a valid rule* | Read the message: usually a name that the metamodel does not have, or a missing colon |
| *Holds*, but you expected a fault | Is the rule about direct children only? Use `descendants(T)`. Is there any `T` at all? A `forall` over nothing is true |
| *Processing has no attribute "function"*, for `p in Primitive` | The metamodel says that a block holds any `Processing`, and the rule sees only what all of those have. Write `descendants(Primitive)` |
| *No verdict* | The model may be too large for this rule, or the run was stopped. Choose a smaller element, or split the rule |

**Try every new rule on a model that should break it.** Lean proves what the rule says, not that it says what you meant.

These forms are part of the language but not of the Lean check yet: `define`, `pointingTo`, `reachableVia`, `reachableBy`, `connected`,
`all`, `any` and `.siblings`. A rule that uses one is reported as not valid. `exists` often does the same: instead of
`!isEmpty(pointingTo(i, Flow, "dst"))` write `exists f in descendants(Flow): f->dst == i`.

## Reference

```
constraintset <Name> for <Concept>

constraint <Name> [error | warning | info]
// What the rule is for
<rule>
```

| Form | |
| --- | --- |
| `forall`, `exists`, `one` `x in <elements> [where <condition>]: <rule>` | every, some, exactly one |
| `T`, `descendants(T)`, `descendants(T, x)` | elements of concept `T`: direct children of the scope, at any depth, below `x` |
| `x.attribute`, `x->pointer`, `x[set]`, `x.parent`, `x.children` | reading an element |
| `and`, `or`, `not`, `!`, `implies` | combining |
| `==`, `!=`, `<`, `<=`, `>`, `>=`, `x in x2[set]` | comparing |
| `count(...)`, `isEmpty(...)`, `unique(<elements>, attribute)` | about a group of elements |
| `supported(x, Connection, End[, Reference->pointer])` | every way from `x` ends in an `End` |
| `true`, `false`, `null`, `"text"`, `42`, `3.14` | values |

Names with spaces or dots are written `«like this»`, see [naming.md](naming.md). How each form becomes Lean is in
[lean-encoding.md](lean-encoding.md#constraints).
