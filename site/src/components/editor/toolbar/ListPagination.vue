<template>
  <EditorToolbarBox :text="$t('toolbar.list_pagination.title')" icon="i-lucide:list">
    <label class="flex items-center gap-2 min-h-10 cursor-pointer">
      <input
        v-model="enabled"
        type="checkbox"
        class="size-4 accent-primary"
        aria-describedby="split-lists-description"
      />
      {{ $t("toolbar.list_pagination.enabled") }}
    </label>
    <p id="split-lists-description" class="mt-2 text-muted-foreground">
      {{ $t("toolbar.list_pagination.description") }}
    </p>
  </EditorToolbarBox>
</template>

<script setup lang="ts">
const { styles, setStyle } = useStyleStore();

const enabled = computed({
  get: () => styles.splitLists === true,
  set: (value: boolean) => {
    void setStyle("splitLists", value);
  }
});
</script>
