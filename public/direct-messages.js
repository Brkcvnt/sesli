export function directMessages({ $, node, socket, username, toast }) {
  let directRecipient, pending, revision = 0;
  $("dm-search").oninput = () => { for (const row of $("dm-messages").children) row.hidden = !row.textContent.toLocaleLowerCase("tr").includes($("dm-search").value.toLocaleLowerCase("tr")); };
  function addDirectMessage(message) {
    if ([...$("dm-messages").children].some(row => row.dataset.messageId === message.id)) return;
    const row = node("p", ""); row.dataset.messageId = message.id;
    row.append(node("strong", "", message.sender + ": "), document.createTextNode(message.body));
    $("dm-messages").append(row);
    while ($("dm-messages").children.length > 100) $("dm-messages").firstChild.remove();
    $("dm-messages").scrollTop = $("dm-messages").scrollHeight;
  }
  async function openDirectMessage(name) {
    if (directRecipient !== name) $("dm-search").value = "";
    directRecipient = name;
    $("dm-title").textContent = name;
    $("dm-messages").replaceChildren();
    $("dm-error").textContent = "";
    if (!$("dm-dialog").open) $("dm-dialog").showModal();
    const request = ++revision; pending = [];
    try {
      const result = await socket.timeout(5000).emitWithAck("directMessage", { name });
      if (directRecipient !== name || request !== revision) return;
      if (result.error) throw Error(result.error);
      $("dm-messages").replaceChildren();
      [...result.messages, ...pending].forEach(addDirectMessage); pending = null;
      $("dm-search").dispatchEvent(new Event("input"));
    } catch (error) { if (directRecipient === name && request === revision) { pending = null; $("dm-error").textContent = error.message; } }
  }
  $("dm-close").onclick = () => { directRecipient = null; revision++; pending = null; $("dm-dialog").close(); };
  $("dm-form").onsubmit = async (event) => {
    event.preventDefault();
    event.submitter.disabled = true;
    const body = $("dm-input").value;
    try {
      const result = await socket.timeout(5000).emitWithAck("directMessage", { name: directRecipient, body });
      if (result.error) throw Error(result.error);
      if ($("dm-input").value === body) $("dm-input").value = "";
    } catch (error) { $("dm-error").textContent = error.message; }
    finally { event.submitter.disabled = false; }
  };
  socket.on("directMessage", (message) => {
    const other = message.sender === username ? message.recipient : message.sender;
    if ($("dm-dialog").open && directRecipient === other) { if (pending) pending.push(message); addDirectMessage(message); $("dm-search").dispatchEvent(new Event("input")); }
    else if (message.sender !== username) toast(message.sender + " sana özel mesaj gönderdi.");
  });

  $("dm-dialog").addEventListener("close", () => { directRecipient = null; revision++; pending = null; });
  return { open: openDirectMessage, resync: () => { if (directRecipient && $("dm-dialog").open) return openDirectMessage(directRecipient); } };
}
