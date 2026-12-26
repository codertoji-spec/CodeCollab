package com.codecollab.app;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** A small scanner that finds comments, strings, numbers and keywords. */
final class Highlighter {
    /** Colors, as resources, so that they follow the light or dark look. */
    static final int COMMENT = R.color.code_comment, STRING = R.color.code_string, NUMBER = R.color.code_number, KEYWORD = R.color.code_keyword, CALL = R.color.code_call;

    static final class Token {
        final int start, end, color;

        Token(int start, int end, int color) {
            this.start = start;
            this.end = end;
            this.color = color;
        }
    }

    private static final class Rules {
        String[] lines = {}, blocks = {};
        String quotes = "\"";
        boolean triple, ignoreCase;
        Set<String> words = new HashSet<>();
    }

    private static final Map<String, Rules> RULES = new HashMap<>();
    private static final String C = "if else for while do switch case default break continue return struct enum union typedef const static extern sizeof void int char float double long short unsigned signed bool true false goto ",
            OOP = "class public private protected new this super try catch finally throw interface abstract extends implements import package null instanceof final throws boolean byte ",
            JS = "var let const function return if else for while do switch case default break continue class extends new this super try catch finally throw typeof instanceof in of delete void yield async await import export from true false null undefined static get set ";

    private static void add(String langs, String lines, String blocks, String quotes, String words, String flags) {
        Rules r = new Rules();
        if (!lines.isEmpty()) r.lines = lines.split(" ");
        if (!blocks.isEmpty()) r.blocks = blocks.split(" ");
        r.quotes = quotes;
        r.words.addAll(Arrays.asList(words.trim().split(" +")));
        r.triple = flags.contains("t");
        r.ignoreCase = flags.contains("i");
        for (String lang : langs.split(" ")) RULES.put(lang, r);
    }

    static {
        String block = "/* */";
        add("javascript spidermonkey", "//", block, "\"'`", JS, "");
        add("typescript", "//", block, "\"'`", JS + "type interface enum implements private public protected readonly as any string number boolean never unknown namespace abstract keyof", "");
        add("java groovy scala kotlin dart swift", "//", block, "\"'", C + OOP + "synchronized volatile transient def val var fun func override object trait when is in as let guard nil where String record sealed", "t");
        add("csharp", "//", block, "\"'", C + OOP + "using namespace var string object get set async await foreach in out ref is as override virtual readonly sealed base", "");
        add("c", "//", block, "\"'", C + "inline volatile register restrict NULL #include #define #ifdef #ifndef #endif #if #else", "");
        add("cpp objectivec d zig pike", "//", block, "\"'", C + OOP + "auto template typename namespace using virtual override delete nullptr operator friend constexpr noexcept std string vector cout cin endl #include #define #ifdef #ifndef #endif #if #else #import @interface @implementation @end @property @autoreleasepool id self nil fn pub var foreach immutable", "");
        add("go", "//", block, "\"'`", "package import func return if else for range switch case default break continue type struct interface map chan go defer select var const nil true false string int int64 float64 byte rune error bool make len append", "");
        add("rust", "//", block, "\"", "fn let mut pub struct enum impl trait use mod crate self Self super match if else for while loop in return break continue move ref const static async await where as dyn unsafe true false i32 i64 u8 u32 u64 usize f64 bool str String Vec Option Some None Result Ok Err", "");
        add("python", "#", "", "\"'", "def class return if elif else for while in not and or is lambda try except finally raise with as import from pass break continue global nonlocal yield async await assert del True False None self print len range", "t");
        add("ruby crystal", "#", "", "\"'`", "def class module end if elsif else unless case when while until for in do begin rescue ensure return yield self super nil true false and or not require attr_accessor puts then", "");
        add("php", "// #", block, "\"'", C + OOP + "function echo foreach as use namespace array isset unset require include elseif fn var", "");
        add("bash", "#", "", "\"'", "if then else elif fi for while until do done case esac in function return local export echo read exit break continue set unset shift", "");
        add("perl", "#", "", "\"'", "my our local sub if elsif else unless while until for foreach return use package print last next and or not", "");
        add("lua", "--", "--[[ ]]", "\"'", "local function end if then elseif else for while do repeat until return break in and or not nil true false print", "");
        add("r julia octave", "# %", "", "\"'", "function if else for while in repeat return break next TRUE FALSE NULL NA library end begin struct module using", "");
        add("coffeescript", "#", "### ###", "\"'`", JS + "then unless until and or not is isnt yes no when", "");
        add("tcl", "#", "", "\"", "proc set if else elseif for foreach while return puts expr incr global upvar switch break continue", "");
        add("elixir", "#", "", "\"'", "def defp defmodule do end if else unless case cond when fn with for in and or not true false nil import alias use require receive after", "t");
        add("nim", "#", "", "\"'", "proc func var let const if elif else for while in return import type object ref case of break continue echo result true false nil and or not", "t");
        add("haskell", "--", "{- -}", "\"", "module where import data type newtype class instance deriving if then else case of let in do main IO Int String Bool True False Maybe Just Nothing", "");
        add("ocaml sml fsharp", "//", "(* *)", "\"", "let rec in fun function match with if then else type module struct end open val mutable of begin and or not true false for while do done to", "");
        add("clojure racket scheme lisp factor", ";", "#| |#", "\"", "define def defn defun let lambda fn if cond else when loop recur do begin ns require nil t true false set! setq quote and or not", "");
        add("erlang prolog", "%", block, "\"'", "module export import case of end if when fun receive after try catch true false is not halt nl write", "");
        add("nasm", ";", "", "\"'", "section global extern mov add sub mul div push pop call ret jmp je jne jg jl jge jle cmp test xor and or not lea inc dec int syscall db dw dd dq equ resb rax rbx rcx rdx rsi rdi rsp rbp eax ebx ecx edx", "i");
        add("ada vb", "--", "", "\"", "with use procedure function is begin end if then else elsif loop for while in out return type record array of declare exception when package body and or not null true false module sub dim as", "i");
        add("fortran", "!", "", "\"'", "program end implicit none integer real character logical print write read if then else do while subroutine function call return contains use module allocate parameter", "i");
        add("pascal", "//", "(* *) { }", "'", "program begin end var const type function procedure if then else for to downto do while repeat until case of array record integer real string boolean uses writeln readln and or not true false", "i");
        add("cobol", "*>", "", "\"'", "identification environment data procedure division section program-id working-storage pic display accept move add subtract multiply divide compute perform until if else end-if end-perform stop run to by giving value", "i");
        add("sql", "--", block, "'\"", "select from where insert into values update set delete create table drop alter add primary key foreign references not null unique default join left right inner outer on group by order having limit offset as and or in is like between distinct count sum avg min max case when then else end integer text varchar union all exists view index", "i");
        add("brainfuck", "", "", "", "", "");
    }

    private Highlighter() {}

    static List<Token> scan(String s, String language) {
        Rules r = RULES.getOrDefault(language, RULES.get("javascript"));
        List<Token> out = new ArrayList<>();
        int n = s.length();
        outer:
        for (int i = 0; i < n; ) {
            char c = s.charAt(i);
            if (Character.isWhitespace(c)) {
                i++;
                continue;
            }
            for (int b = 0; b + 1 < r.blocks.length; b += 2) {
                if (s.startsWith(r.blocks[b], i)) {
                    int end = s.indexOf(r.blocks[b + 1], i + r.blocks[b].length());
                    end = end < 0 ? n : end + r.blocks[b + 1].length();
                    out.add(new Token(i, end, COMMENT));
                    i = end;
                    continue outer;
                }
            }
            for (String line : r.lines) {
                // "#" also appears inside words such as $# or a#b.
                if (s.startsWith(line, i) && (!line.equals("#") || i == 0 || "$&{".indexOf(s.charAt(i - 1)) < 0)) {
                    int end = s.indexOf('\n', i);
                    if (end < 0) end = n;
                    out.add(new Token(i, end, COMMENT));
                    i = end;
                    continue outer;
                }
            }
            if (r.quotes.indexOf(c) >= 0) {
                int end = stringEnd(s, i, r.triple);
                out.add(new Token(i, end, STRING));
                i = end;
                continue;
            }
            if (c >= '0' && c <= '9') {
                int end = i + 1;
                while (end < n && (Character.isLetterOrDigit(s.charAt(end)) || s.charAt(end) == '.' || s.charAt(end) == '_')) end++;
                out.add(new Token(i, end, NUMBER));
                i = end;
                continue;
            }
            if (Character.isLetter(c) || c == '_' || c == '#' || c == '@') {
                int end = i + 1;
                while (end < n && (Character.isLetterOrDigit(s.charAt(end)) || s.charAt(end) == '_'
                        || (s.charAt(end) == '-' && language.equals("cobol")))) end++;
                String word = s.substring(i, end);
                if (r.words.contains(r.ignoreCase ? word.toLowerCase(Locale.ROOT) : word)) out.add(new Token(i, end, KEYWORD));
                else if (end < n && s.charAt(end) == '(') out.add(new Token(i, end, CALL));
                i = end;
                continue;
            }
            i++;
        }
        return out;
    }

    private static int stringEnd(String s, int i, boolean triple) {
        char quote = s.charAt(i);
        String three = "" + quote + quote + quote;
        if (triple && s.startsWith(three, i)) {
            int end = s.indexOf(three, i + 3);
            return end < 0 ? s.length() : end + 3;
        }
        for (int j = i + 1; j < s.length(); j++) {
            char c = s.charAt(j);
            if (c == '\\') j++;
            else if (c == quote) return j + 1;
            else if (c == '\n' && quote != '`') return j;
        }
        return s.length();
    }
}
