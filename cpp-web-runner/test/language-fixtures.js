const nasmConsole = `default rel
global main
extern printf
extern getchar
section .rodata
prompt: db "Input: ", 0
format: db "%c", 10, 0
section .text
main:
  push rbp
  mov rbp, rsp
  lea rdi, [prompt]
  xor eax, eax
  call printf
  call getchar
  mov esi, eax
  lea rdi, [format]
  xor eax, eax
  call printf
  xor eax, eax
  pop rbp
  ret
section .note.GNU-stack noalloc noexec nowrite progbits`;

const languages = {
  cpp: '#include <iostream>\nint main() { std::cout << 42 << "\\n"; }',
  c: '#include <stdio.h>\nint main(void) { puts("42"); }',
  javascript: 'console.log(42)',
  typescript: 'const value: number = 42; console.log(value);',
  coffeescript: 'console.log 42',
  python: 'print(42)',
  java: 'public class Main { public static void main(String[] args) { System.out.println(42); } }',
  csharp: 'class MainProgram { static void Main() { System.Console.WriteLine(42); } }',
  go: 'package main\nimport "fmt"\nfunc main() { fmt.Println(42) }',
  rust: 'fn main() { println!("42"); }',
  ruby: 'puts 42',
  php: '<?php echo "42\\n";',
  bash: 'echo 42',
  perl: 'print "42\\n";',
  lua: 'print(42)',
  tcl: 'puts 42',
  r: 'cat(42, "\\n", sep = "")',
  haskell: 'main = print 42',
  groovy: 'println 42',
  clojure: '(println 42)',
  elixir: 'IO.puts(42)',
  erlang: 'main(_) -> io:format("42~n").',
  ocaml: 'let () = print_endline "42"',
  racket: '#lang racket\n(displayln 42)',
  scheme: '(display 42) (newline)',
  lisp: '(format t "42~%")',
  nasm: `global _start
section .rodata
answer: db "42", 10
section .text
_start:
  mov ecx, 2000000
.work:
  dec ecx
  jnz .work
  mov eax, 1
  mov edi, 1
  lea rsi, [rel answer]
  mov edx, 3
  syscall
  mov eax, 60
  xor edi, edi
  syscall`,
  objectivec: `#include <stdio.h>
#include <objc/Object.h>
@interface Answer : Object
+ (int)value;
@end
@implementation Answer
+ (int)value { return 42; }
@end
int main(void) { printf("%d\\n", [Answer value]); return 0; }`,
  d: 'import std.stdio; void main() { writeln(42); }',
  nim: 'echo 42',
  ada: 'with Ada.Integer_Text_IO; procedure Main is begin Ada.Integer_Text_IO.Put(42, Width => 0); end Main;',
  fortran: "program main\nwrite(*,'(I0)') 42\nend program main",
  pascal: 'program Main; begin writeln(42) end.',
  cobol: 'identification division.\nprogram-id. answer.\nprocedure division.\ndisplay "42".\nstop run.\n',
  prolog: ':- initialization(main).\nmain :- writeln(42).',
  sql: 'SELECT 42;',
  brainfuck: ',.,.',
};

module.exports = { languages, nasmConsole };
