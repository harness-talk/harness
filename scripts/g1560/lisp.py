"""A very small Lisp: enough to write the transcription pipeline as a program that rewrites itself.

The evolution step writes its result back out as Lisp (evolved.lisp), and the next run `load`s it,
so the correction rules live in the program text rather than in hidden state.
"""
from __future__ import annotations

import re
from pathlib import Path


class Sym(str):
    pass


TOKEN = re.compile(r'\s*(;[^\n]*|"(?:\\.|[^"\\])*"|[()\']|[^\s()\']+)')


def tokenize(src: str) -> list[str]:
    out = []
    for m in TOKEN.finditer(src):
        t = m.group(1)
        if t and not t.startswith(";"):
            out.append(t)
    return out


def parse_all(src: str) -> list:
    toks = tokenize(src)
    pos = 0

    def read():
        nonlocal pos
        t = toks[pos]
        pos += 1
        if t == "(":
            lst = []
            while toks[pos] != ")":
                lst.append(read())
            pos += 1
            return lst
        if t == ")":
            raise SyntaxError("unexpected )")
        if t == "'":
            return [Sym("quote"), read()]
        if t.startswith('"'):
            return bytes(t[1:-1], "utf-8").decode("unicode_escape")
        try:
            return int(t)
        except ValueError:
            try:
                return float(t)
            except ValueError:
                return Sym(t)

    forms = []
    while pos < len(toks):
        forms.append(read())
    return forms


def to_sexpr(x) -> str:
    if isinstance(x, Sym):
        return str(x)
    if isinstance(x, str):
        return '"' + x.replace("\\", "\\\\").replace('"', '\\"') + '"'
    if isinstance(x, (list, tuple)):
        return "(" + " ".join(to_sexpr(i) for i in x) + ")"
    return str(x)


class Env(dict):
    def __init__(self, names=(), vals=(), outer=None):
        super().__init__(zip(names, vals))
        self.outer = outer

    def find(self, k):
        if k in self:
            return self
        if self.outer is None:
            raise NameError(f"unbound symbol: {k}")
        return self.outer.find(k)


class Lambda:
    def __init__(self, params, body, env, interp):
        self.params, self.body, self.env, self.interp = params, body, env, interp

    def __call__(self, *args):
        env = Env(self.params, args, self.env)
        result = None
        for form in self.body:
            result = self.interp.eval(form, env)
        return result


class Interpreter:
    def __init__(self, primitives: dict, base: Path):
        self.base = base
        self.globals = Env()
        self.globals.update(
            {
                "+": lambda *a: sum(a),
                "-": lambda a, b=None: -a if b is None else a - b,
                "<": lambda a, b: a < b,
                ">": lambda a, b: a > b,
                "=": lambda a, b: a == b,
                "list": lambda *a: list(a),
                "car": lambda l: l[0],
                "cdr": lambda l: l[1:],
                "cons": lambda a, l: [a, *l],
                "null?": lambda l: len(l) == 0,
                "range": lambda a, b: list(range(a, b + 1)),
                "print": lambda *a: print(*a),
            }
        )
        self.globals.update(primitives)

    def eval(self, x, env=None):
        env = env if env is not None else self.globals
        if isinstance(x, Sym):
            return env.find(x)[x]
        if not isinstance(x, list):
            return x
        if not x:
            return []
        op, *args = x
        if op == "quote":
            return args[0]
        if op == "if":
            test, then, *alt = args
            return self.eval(then if self.eval(test, env) else (alt[0] if alt else []), env)
        if op == "define":
            name, value = args
            env[name] = self.eval(value, env)
            return None
        if op == "set!":
            name, value = args
            env.find(name)[name] = self.eval(value, env)
            return None
        if op == "lambda":
            params, *body = args
            return Lambda(params, body, env, self)
        if op == "let":
            bindings, *body = args
            inner = Env([b[0] for b in bindings], [self.eval(b[1], env) for b in bindings], env)
            return Lambda([], body, inner, self)()
        if op == "begin":
            result = None
            for form in args:
                result = self.eval(form, env)
            return result
        if op == "load":
            return self.run_file(self.base / self.eval(args[0], env), optional=True)
        fn = self.eval(op, env)
        return fn(*[self.eval(a, env) for a in args])

    def run(self, src: str):
        result = None
        for form in parse_all(src):
            result = self.eval(form)
        return result

    def run_file(self, path: Path, optional: bool = False):
        if not path.exists():
            if optional:
                return None
            raise FileNotFoundError(path)
        return self.run(path.read_text())
