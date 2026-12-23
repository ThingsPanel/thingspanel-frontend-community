<script setup lang="ts" generic="T extends string">
defineProps<{
  label: string
  options: { value: T; label: string }[]
  value: T
  disabled: boolean
  name: string
}>()
defineEmits<{ select: [value: T] }>()
</script>

<template>
  <fieldset class="delivery-choice" :disabled="disabled">
    <legend>{{ label }}</legend>
    <div class="choice-list">
      <label v-for="option in options" :key="option.value" :class="{ active: value === option.value }">
        <input
          type="radio"
          :name="name"
          :checked="value === option.value"
          :value="option.value"
          @change="$emit('select', option.value)"
        />
        {{ option.label }}
      </label>
    </div>
  </fieldset>
</template>

<style scoped>
.delivery-choice {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}
legend {
  margin-bottom: 8px;
  padding: 0;
}
.choice-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 22px;
}
label {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  cursor: pointer;
}
input {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--delivery-primary);
}
.active {
  color: var(--delivery-primary);
}
fieldset:disabled label {
  cursor: default;
  opacity: 0.7;
}
</style>
