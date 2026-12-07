import snippetData from '../data/snippets.json';

export function getSnippets(topicId){
    // "_extends" in snippets.json maps a topic to the topic it inherits from
    // (e.g. nodejs -> js), so those topics also get the parent's snippets.
    const parent = snippetData._extends?.[topicId];
    return {
        ...(snippetData._global || {}),
        ...(parent ? snippetData[parent] || {} : {}),
        ...(snippetData[topicId] || {}),
    };
}
export function expandSnippetAt(value, pos, snippets){
    const trigger = value.slice(0, pos).match(/(\S+)$/)?.[1];
    if (!trigger || !Object.prototype.hasOwnProperty.call(snippets, trigger)) return null;
    const raw = snippets[trigger];
    const cursorAt = raw.indexOf('$0');
    const text = raw.replace('$0', '');
    const start = pos - trigger.length;
    return {
        value : value.slice(0, start) + text + value.slice(pos),
        caret: cursorAt === -1 ? start + text.length : start + cursorAt,
    };
}