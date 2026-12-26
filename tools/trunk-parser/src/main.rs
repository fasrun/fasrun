// Isolated, single-request tree-sitter worker. No checkout, network or repository commands.
use serde_json::{json, Value};
use std::{collections::BTreeMap, io};
use tree_sitter::{Language, Node, Parser};

fn language(ext: &str) -> Option<Language> {
    Some(match ext {
        "ts" | "mts" | "cts" => tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into(),
        "tsx" => tree_sitter_typescript::LANGUAGE_TSX.into(),
        "js" | "mjs" | "cjs" | "jsx" => tree_sitter_javascript::LANGUAGE.into(),
        "py" => tree_sitter_python::LANGUAGE.into(),
        "go" => tree_sitter_go::LANGUAGE.into(),
        "java" => tree_sitter_java::LANGUAGE.into(),
        "rs" => tree_sitter_rust::LANGUAGE.into(),
        _ => return None,
    })
}

fn symbol(node: Node, ext: &str, source: &[u8]) -> Option<Value> {
    let kind = match node.kind() {
        "function_declaration"
        | "function_definition"
        | "function_item"
        | "generator_function_declaration" => "function",
        "class_declaration" | "class_definition" | "struct_item" | "record_declaration" => "class",
        "interface_declaration" | "trait_item" => "interface",
        "type_alias_declaration" | "type_spec" | "type_item" => "type",
        "enum_declaration" | "enum_item" => "enum",
        "variable_declarator" | "const_spec" | "const_item" | "var_spec" => "const",
        "method_declaration" => "method",
        "mod_item" => "module",
        _ => return None,
    };
    let name = node.child_by_field_name("name")?.utf8_text(source).ok()?;
    let exported = match ext {
        "py" => !name.starts_with('_'),
        "go" => name.starts_with(char::is_uppercase),
        "java" => node
            .utf8_text(source)
            .ok()?
            .split_whitespace()
            .take(4)
            .any(|s| s == "public"),
        "rs" => node.utf8_text(source).ok()?.starts_with("pub "),
        _ => node.parent().is_some_and(|p| {
            p.kind() == "export_statement"
                || (p.kind() == "lexical_declaration"
                    && p.parent().is_some_and(|a| a.kind() == "export_statement"))
        }),
    };
    if !exported
        || name.len() > 200
        || !name
            .chars()
            .all(|c| c.is_alphanumeric() || c == '_' || c == '$')
    {
        return None;
    }
    Some(
        json!({"name":name,"kind":kind,"line":node.start_position().row+1,"signature":name,"exported":true}),
    )
}

fn parse(files: BTreeMap<String, String>) -> BTreeMap<String, Vec<Value>> {
    let mut parser = Parser::new();
    files
        .into_iter()
        .map(|(path, text)| {
            let ext = path.rsplit('.').next().unwrap_or("");
            let mut symbols = Vec::new();
            if let Some(lang) = language(ext) {
                parser.set_language(&lang).unwrap();
                let tree = parser.parse(&text, None).unwrap();
                let mut cursor = tree.walk();
                'walk: loop {
                    let n = cursor.node();
                    if let Some(mut entry) = symbol(n, ext, text.as_bytes()) {
                        entry["filePath"] = json!(path);
                        symbols.push(entry);
                    }
                    if !matches!(n.kind(), "block" | "statement_block") && cursor.goto_first_child()
                    {
                        continue;
                    }
                    while !cursor.goto_next_sibling() {
                        if !cursor.goto_parent() {
                            break 'walk;
                        }
                    }
                }
            }
            (path, symbols)
        })
        .collect()
}
fn main() {
    let files = serde_json::from_reader(io::stdin().lock()).unwrap();
    serde_json::to_writer(io::stdout().lock(), &parse(files)).unwrap();
}

#[test]
fn ignores_comments_strings_and_private_symbols() {
    let result=parse(BTreeMap::from([("app.ts".into(),"// export class Fake {}\nconst hidden = 'export function fake()';\nexport async function\n real() {}".into()),("app.go".into(),"package app\nfunc Public() {}\nfunc private() {}".into())]));
    assert_eq!(result["app.ts"].len(), 1);
    assert_eq!(result["app.ts"][0]["name"], "real");
    assert_eq!(result["app.go"].len(), 1);
}
