<script setup lang="ts">
import { withBase } from 'vitepress';

defineProps<{
    src: string;
    alt: string;
    width?: number | string;
    height?: number | string;
}>();
</script>

<template>
    <figure class="doc-screenshot">
        <a class="doc-screenshot__link" :href="withBase(src)" target="_blank" rel="noopener">
            <img
                class="doc-screenshot__image"
                :src="withBase(src)"
                :alt="alt"
                :width="width"
                :height="height"
                loading="lazy"
                decoding="async"
            />
        </a>
        <figcaption class="doc-screenshot__caption">{{ alt }}</figcaption>
    </figure>
</template>
